// assetMethods.uploadFile through the API's upload URL (PROD-3578): feature detection, one PUT, blocks, errors.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, blockIds, DirectUploadError } = require("../dist");

let server;
let baseUrl;
let log; // every request: { method, path, query, headers, body }
let api; // how the fake API answers
let azure; // how the fake storage answers

before(async () => {
    server = http.createServer((req, res) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
            const url = new URL(req.url, baseUrl);
            const body = Buffer.concat(chunks);
            log.push({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body });
            const send = (status, obj, type = "application/json") => { res.writeHead(status, { "Content-Type": type }); res.end(typeof obj === "string" ? obj : JSON.stringify(obj)); };

            if (url.pathname.startsWith("/azure/")) return azure(req, url, body, send);
            if (url.pathname.endsWith("/media/upload-url")) return api.issue(req, body, send);
            if (url.pathname.endsWith("/complete")) return api.complete(req, url, send);
            if (url.pathname.endsWith("/asset/upload")) return send(200, [{ mediaID: 5, fileName: "m.png", edgeUrl: "https://cdn.example/m.png" }]);
            send(404, {});
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
    log = [];
    api = {
        issue: (req, body, send) => send(200, {
            uploadId: "abc123", uploadUrl: `${baseUrl}/azure/inst/_uploads/abc123?sv=2021&sig=SECRETSIG`, method: "PUT",
            headers: { "x-ms-blob-type": "BlockBlob", "x-ms-blob-content-type": "image/png" }, expiresAt: "2026-12-07T12:15:00Z", maxSize: 1073741824,
        }),
        complete: (req, url, send) => send(200, { mediaID: 77, fileName: "a.png", edgeUrl: "https://cdn.example/a.png", size: 7 }),
    };
    azure = (req, url, body, send) => send(201, "", "text/plain");
});

const client = (apiVersion = "v1") => new ApiClient({ token: "test", apiVersion, baseUrl });
const png = () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const calls = (suffix) => log.filter((r) => r.path.endsWith(suffix));

test("a small file: one upload-url request, one PUT to storage, one complete; nothing goes through asset/upload", async () => {
    const media = await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png", folder: "/images/heroes/" });
    assert.equal(media.route, "direct");
    assert.equal(media.mediaID, 77);
    assert.equal(media.uploadedBytes, 7);
    assert.equal(calls("/asset/upload").length, 0);

    const issue = calls("/media/upload-url")[0];
    assert.equal(issue.method, "POST");
    assert.equal(issue.path, "/api/v1/instance/g-u/media/upload-url");
    assert.deepEqual(JSON.parse(issue.body.toString()), { fileName: "a.png", folder: "images/heroes", contentType: "image/png", size: 7 });
    assert.equal(issue.headers.authorization, "Bearer test");

    const put = log.find((r) => r.path.startsWith("/azure/"));
    assert.equal(put.method, "PUT");
    assert.equal(put.headers["x-ms-blob-type"], "BlockBlob");
    assert.equal(put.headers["x-ms-blob-content-type"], "image/png");
    assert.equal(put.headers.authorization, undefined, "the token is for the API, never storage");
    assert.deepEqual(put.body, png());

    const done = calls("/complete")[0];
    assert.equal(done.method, "POST");
    assert.equal(done.path, "/api/v1/instance/g-u/media/upload-url/abc123/complete");
});

test("a v2 instance uses the same routes on /api/v2/", async () => {
    const media = await new ApiClient({ token: "t", apiVersion: "v2", baseUrl }).assetMethods.uploadFile("g-u", png(), { fileName: "a.png" });
    assert.equal(media.route, "direct");
    assert.equal(calls("/media/upload-url")[0].path, "/api/v2/instance/g-u/media/upload-url");
    assert.equal(calls("/complete")[0].path, "/api/v2/instance/g-u/media/upload-url/abc123/complete");
});

test("a file above the threshold goes in blocks on the same URL, then one block list, then complete", async () => {
    const data = Buffer.alloc(2500, 7);
    const media = await client().assetMethods.uploadFile("g-u", data, { fileName: "big.mp4", blockThresholdBytes: 1000, blockSizeBytes: 1000 });
    assert.equal(media.route, "direct");

    const puts = log.filter((r) => r.path.startsWith("/azure/"));
    const blocks = puts.filter((r) => r.query.get("comp") === "block");
    assert.equal(blocks.length, 3);
    const ids = blockIds(3);
    assert.deepEqual(blocks.map((b) => b.query.get("blockid")).sort(), [...ids].sort());
    assert.ok(blocks.every((b) => b.query.get("sig") === "SECRETSIG" && b.headers["x-ms-blob-type"] === undefined));
    assert.deepEqual(blocks.map((b) => b.body.length).sort((a, b) => a - b), [500, 1000, 1000]);
    // each block's bytes are the right slice
    assert.equal(Buffer.concat(ids.map((id) => blocks.find((b) => b.query.get("blockid") === id).body)).equals(data), true);

    const list = puts.find((r) => r.query.get("comp") === "blocklist");
    assert.equal(list.headers["x-ms-blob-content-type"], "image/png");
    assert.equal(list.body.toString(), `<?xml version="1.0" encoding="utf-8"?><BlockList>${ids.map((i) => `<Latest>${i}</Latest>`).join("")}</BlockList>`);
    assert.ok(log.indexOf(list) > log.indexOf(blocks[blocks.length - 1]), "the list comes after every block");
    assert.equal(calls("/complete").length, 1);
});

test("block ids are base64 and all the same length", () => {
    const ids = blockIds(12000);
    assert.equal(new Set(ids.map((i) => i.length)).size, 1);
    assert.equal(new Set(ids).size, 12000);
});

test("progress is reported as bytes are sent", async () => {
    const seen = [];
    await client().assetMethods.uploadFile("g-u", Buffer.alloc(2500, 1), { fileName: "p.bin", blockThresholdBytes: 1000, blockSizeBytes: 1000, onProgress: (p) => seen.push(p.loaded) });
    assert.equal(seen.length, 3);
    assert.equal(seen[seen.length - 1], 2500);
});

test("an API without the route (404) falls back to asset/upload, and the SDK doesn't ask again", async () => {
    api.issue = (req, body, send) => send(404, {});
    const c = client();
    const first = await c.assetMethods.uploadFile("g-u", png(), { fileName: "a.png" });
    assert.equal(first.route, "multipart");
    assert.equal(calls("/media/upload-url").length, 1);
    const second = await c.assetMethods.uploadFile("g-u", png(), { fileName: "b.png" });
    assert.equal(second.route, "multipart");
    assert.equal(calls("/media/upload-url").length, 1, "asked once per instance");
    assert.equal(calls("/asset/upload").length, 2);
});

test("501 and 503 (not set up for this instance's storage) also fall back", async () => {
    for (const status of [501, 503, 405]) {
        log = [];
        api.issue = (req, body, send) => send(status, { message: "no" });
        const m = await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png" });
        assert.equal(m.route, "multipart", `status ${status}`);
    }
});

test("a refusal from the API (bad name, too large, no permission) is thrown, not retried by multipart", async () => {
    for (const status of [400, 403, 413]) {
        log = [];
        api.issue = (req, body, send) => send(status, { message: "refused " + status });
        await assert.rejects(() => client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png" }), new RegExp(`HTTP ${status}.*refused ${status}`));
        assert.equal(calls("/asset/upload").length, 0);
    }
});

test("options.direct=false and options.assetGuid use asset/upload without asking", async () => {
    const a = await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png", direct: false });
    const b = await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png", assetGuid: "11111111-1111-1111-1111-111111111111" });
    assert.equal(a.route, "multipart");
    assert.equal(b.route, "multipart");
    assert.equal(calls("/media/upload-url").length, 0);
});

test("storage refusing the PUT is an error that names Azure's code and never carries the URL", async () => {
    azure = (req, url, body, send) => send(403, '<?xml version="1.0"?><Error><Code>AuthenticationFailed</Code><Message>x</Message></Error>', "application/xml");
    await assert.rejects(
        () => client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png" }),
        (err) => {
            assert.match(err.message, /HTTP 403 \(AuthenticationFailed\)/);
            assert.doesNotMatch(err.message, /SECRETSIG|sig=|127\.0\.0\.1/);
            return true;
        });
    assert.equal(calls("/complete").length, 0, "no complete for bytes that never arrived");
});

test("a busy storage (503) is sent again, then it works", async () => {
    let n = 0;
    azure = (req, url, body, send) => (++n === 1 ? send(503, "busy", "text/plain") : send(201, "", "text/plain"));
    const m = await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png", retries: 2 });
    assert.equal(m.route, "direct");
    assert.equal(n, 2);
});

test("a complete the API refuses (415 content isn't what the name says) is thrown with the API's message", async () => {
    api.complete = (req, url, send) => send(415, { message: "The file is named .png but its content isn't that kind of file." });
    await assert.rejects(() => client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png" }), /HTTP 415.*content isn't that kind of file/);
});

test("the gallery and the focal point go in the upload-url request", async () => {
    await client().assetMethods.uploadFile("g-u", png(), { fileName: "a.png", galleryID: 12, focalX: 0.25, focalY: 0.5 });
    const body = JSON.parse(calls("/media/upload-url")[0].body.toString());
    assert.equal(body.groupingID, 12);
    assert.equal(body.focalX, "0.25");
    assert.equal(body.focalY, "0.5");
});
