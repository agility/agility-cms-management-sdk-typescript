// assetMethods.uploadFile (3.0). Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const { ApiClient, normalizeFolder, contentTypeFor } = require("../dist");

let server;
let baseUrl;
let requests = [];
let replies = []; // one { status, body } per request, in order; the last one repeats

before(async () => {
    server = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
            const body = Buffer.concat(chunks);
            // an API without direct uploads (before PROD-3578): the upload-url route isn't there, so uploadFile falls back to multipart
            if (req.url.includes("/media/upload-url")) { res.writeHead(404, { "Content-Type": "application/json" }); res.end("{}"); return; }
            requests.push({ method: req.method, url: req.url, headers: req.headers, body });
            const reply = replies.length > 1 ? replies.shift() : replies[0];
            res.writeHead(reply.status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(reply.body));
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
    requests = [];
    replies = [{ status: 200, body: [{ mediaID: 9, fileName: "a.png", edgeUrl: "https://cdn.example/a.png" }] }];
});

const assets = () => new ApiClient({ token: "test", apiVersion: "v1", baseUrl }).assetMethods;

/** The one file part of a multipart body: its headers and its bytes. */
function filePart(req) {
    const boundary = /boundary=(.+)$/.exec(req.headers["content-type"])[1];
    const parts = req.body.toString("latin1").split(`--${boundary}`);
    const part = parts.find((p) => p.includes('name="files"'));
    const [head, ...rest] = part.split("\r\n\r\n");
    return { head, bytes: Buffer.from(rest.join("\r\n\r\n").replace(/\r\n$/, ""), "latin1") };
}

test("a Buffer goes to asset/upload as one multipart file with its name, type and folder", async () => {
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const media = await assets().uploadFile("00000000-u", data, { fileName: "a.png", folder: "/images/heroes/" });
    assert.equal(media.mediaID, 9);
    assert.equal(media.edgeUrl, "https://cdn.example/a.png");
    assert.equal(media.uploadedBytes, 7);
    assert.equal(media.attempts, 1);
    assert.equal(media.route, "multipart");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "POST");
    assert.equal(requests[0].url, "/api/v1/instance/00000000-u/asset/upload?folderPath=images%2Fheroes&groupingID=-1");
    assert.match(requests[0].headers["content-type"], /^multipart\/form-data; boundary=/);
    assert.equal(requests[0].headers.authorization, "Bearer test");
    const part = filePart(requests[0]);
    assert.match(part.head, /filename="a.png"/);
    assert.match(part.head, /Content-Type: image\/png/i);
    assert.deepEqual(part.bytes, data);
});

test("a path is read from disk, and its name and type come from the path", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sdk-upload-")), "clip.mp4");
    fs.writeFileSync(file, Buffer.alloc(4096, 7));
    const progress = [];
    await assets().uploadFile("00000000-u", file, { onProgress: (p) => progress.push(p) });
    const part = filePart(requests[0]);
    assert.match(part.head, /filename="clip.mp4"/);
    assert.match(part.head, /Content-Type: video\/mp4/i);
    assert.equal(part.bytes.length, 4096);
    assert.ok(progress.length > 0, "progress is reported");
    assert.ok(progress[progress.length - 1].loaded > 0);
    assert.equal(requests[0].url.includes("folderPath=%2F"), true);
});

test("a Blob keeps its own type; a stream needs a file name", async () => {
    await assets().uploadFile("00000000-u", new Blob(["hello"], { type: "text/plain" }), { fileName: "note.bin" });
    assert.match(filePart(requests[0]).head, /Content-Type: text\/plain/i);
    await assets().uploadFile("00000000-u", Readable.from([Buffer.from("ab"), Buffer.from("cd")]), { fileName: "s.txt" });
    assert.equal(filePart(requests[1]).bytes.toString(), "abcd");
    await assert.rejects(assets().uploadFile("00000000-u", Buffer.from("x")), /fileName/);
});

test("gallery, GUID and focal point are sent", async () => {
    await assets().uploadFile("00000000-u", Buffer.from("x"), { fileName: "g.jpg", galleryID: 12, assetGuid: "1b2c", focalX: 0.25, focalY: 0.5 });
    assert.equal(requests[0].url, "/api/v1/instance/00000000-u/asset/upload?folderPath=%2F&groupingID=12&focalX=0.25&focalY=0.5");
    assert.match(requests[0].body.toString("latin1"), /name="guid"\r\n\r\n1b2c/);
});

test("a transient failure is sent again; the result says how many attempts it took", async () => {
    replies = [{ status: 503, body: {} }, { status: 502, body: {} }, { status: 200, body: [{ mediaID: 3 }] }];
    const media = await assets().uploadFile("00000000-u", Buffer.from("x"), { fileName: "r.png", retries: 2 });
    assert.equal(media.mediaID, 3);
    assert.equal(media.attempts, 3);
    assert.equal(requests.length, 3);
});

test("a 400 is thrown at once with the API's message", async () => {
    replies = [{ status: 400, body: { statusCode: 400, exceptionMessage: "The file name may not contain an # or $ or & character." } }];
    await assert.rejects(assets().uploadFile("00000000-u", Buffer.from("x"), { fileName: "a#b.png" }), /may not contain/);
    assert.equal(requests.length, 1);
});

test("an empty file is refused before anything is sent", async () => {
    await assert.rejects(assets().uploadFile("00000000-u", Buffer.alloc(0), { fileName: "e.png" }), /empty/);
    assert.equal(requests.length, 0);
});

test("normalizeFolder and contentTypeFor", () => {
    assert.equal(normalizeFolder(undefined), "/");
    assert.equal(normalizeFolder("/"), "/");
    assert.equal(normalizeFolder("\\a\\b\\"), "a/b");
    assert.equal(contentTypeFor("X.JPG"), "image/jpeg");
    assert.equal(contentTypeFor("noext"), "application/octet-stream");
});
