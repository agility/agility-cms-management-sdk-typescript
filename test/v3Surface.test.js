// 3.0 call shapes: typed errors, batch polling, comments, onRequest, clearer names, iterators.
// Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const sdk = require("../dist");
const { ApiClient, Exception, NotFoundError, ConflictError, BadRequestError, InternalServerError, ConnectionError, BatchTimeoutError } = sdk;

let server;
let baseUrl;
let requests = [];
let answer;

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
            const r = { method: req.method, url: req.url, raw };
            requests.push(r);
            const reply = answer(r);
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
    answer = () => ({ status: 200, body: {} });
});

const client = (extra = {}) => new ApiClient({ token: "test", apiVersion: "v1", baseUrl, ...extra });
const G = "00000000-u";

test("an API error is the class for its status, still an Exception, with the API's message", async () => {
    for (const [status, cls] of [[400, BadRequestError], [404, NotFoundError], [409, ConflictError], [500, InternalServerError]]) {
        answer = () => ({ status, body: { statusCode: status, exceptionMessage: `api says ${status}` } });
        await assert.rejects(client().contentMethods.getContentItem(1, G, "en-us"), (err) => {
            assert.ok(err instanceof cls, `${status} is ${cls.name}`);
            assert.ok(err instanceof Exception);
            assert.equal(err.statusCode, status);
            assert.equal(err.apiMessage, `api says ${status}`);
            assert.match(err.message, new RegExp(`\\(HTTP ${status}\\): api says ${status}`));
            assert.equal(err.name, cls.name);
            return true;
        });
    }
});

test("no answer at all is a ConnectionError", async () => {
    const c = new ApiClient({ token: "t", apiVersion: "v1", baseUrl: "http://127.0.0.1:1" });
    await assert.rejects(c.contentMethods.getContentItem(1, G, "en-us"), (err) => err instanceof ConnectionError && err instanceof Exception);
});

test("batch polling waits between checks by default and stops with BatchTimeoutError", async () => {
    answer = (r) => (r.url.includes("/batch/") ? { status: 200, body: { batchID: 7, batchState: 2, items: [] } } : { status: 200, body: 7 });
    const started = Date.now();
    await assert.rejects(client({ duration: 20, retryCount: 3 }).contentMethods.publishContent(5, G, "en-us"), (err) => {
        assert.ok(err instanceof BatchTimeoutError, err.name);
        assert.ok(err instanceof Exception);
        assert.equal(err.batch.batchID, 7);
        return true;
    });
    assert.equal(requests.filter((r) => r.url.includes("/batch/")).length, 3);
    assert.ok(Date.now() - started >= 40, "waited between checks");
});

test("an error reading the batch is thrown as it is, not as a timeout", async () => {
    answer = (r) => (r.url.includes("/batch/") ? { status: 403, body: { exceptionMessage: "no access to batch" } } : { status: 200, body: 7 });
    await assert.rejects(client({ duration: 1, retryCount: 5 }).contentMethods.publishContent(5, G, "en-us"), (err) => {
        assert.equal(err.statusCode, 403);
        assert.match(err.message, /no access to batch/);
        assert.doesNotMatch(err.message, /Timeout/);
        return true;
    });
});

test("workflow comments are encoded, and left out when there are none", async () => {
    answer = () => ({ status: 200, body: 9 });
    await client().contentMethods.publishContent(5, G, "en-us", "a & b", true);
    await client().pageMethods.publishPage(6, G, "en-us", null, true);
    assert.equal(requests[0].url, `/api/v1/instance/${G}/en-us/item/5/publish?comments=a%20%26%20b`);
    assert.equal(requests[1].url, `/api/v1/instance/${G}/en-us/page/6/publish`);
});

test("onRequest is told each request, and a throwing hook doesn't break the call", async () => {
    const events = [];
    answer = () => ({ status: 200, body: { contentID: 1 } });
    await client({ onRequest: (e) => { events.push(e); throw new Error("ignored"); } }).contentMethods.getContentItem(1, G, "en-us");
    assert.equal(events.length, 1);
    assert.equal(events[0].method, "GET");
    assert.equal(events[0].status, 200);
    assert.equal(events[0].apiVersion, "v1");
    assert.match(events[0].url, /\/api\/v1\/instance\/00000000-u\/en-us\/item\/1$/);
    assert.equal(typeof events[0].durationMs, "number");
});

test("clearer names call the same routes as the 2.x names", async () => {
    answer = () => ({ status: 200, body: 9 });
    const c = client();
    await c.contentMethods.unpublishContent(5, G, "en-us", null, true);
    await c.contentMethods.requestContentApproval(5, G, "en-us", null, true);
    await c.pageMethods.unpublishPage(6, G, "en-us", null, true);
    await c.pageMethods.requestPageApproval(6, G, "en-us", null, true);
    await c.pageMethods.getPageTemplateByName(G, "en-us", "Main");
    await c.webhookMethods.listWebhooks(G);
    await c.modelMethods.getContentModels(G, { includeComponents: true });
    await c.modelMethods.getComponentModels(G);
    assert.deepEqual(requests.map((r) => r.url), [
        `/api/v1/instance/${G}/en-us/item/5/unpublish`,
        `/api/v1/instance/${G}/en-us/item/5/request-approval`,
        `/api/v1/instance/${G}/en-us/page/6/unpublish`,
        `/api/v1/instance/${G}/en-us/page/6/request-approval`,
        `/api/v1/instance/${G}/en-us/page/template/Main`,
        `/api/v1/instance/${G}/webhook/list?take=20`,
        `/api/v1/instance/${G}/model/list/false?includeModules=true`,
        `/api/v1/instance/${G}/model/list-page-modules/false`,
    ]);
});

test("iterateContentList walks every page and stops after the last", async () => {
    const all = Array.from({ length: 5 }, (_, i) => ({ contentID: i + 1 }));
    answer = (r) => {
        const u = new URL(r.url, "http://x");
        const take = Number(u.searchParams.get("take")), skip = Number(u.searchParams.get("skip"));
        return { status: 200, body: { totalCount: all.length, items: all.slice(skip, skip + take) } };
    };
    const seen = [];
    for await (const item of client().contentMethods.iterateContentList("posts", G, "en-us", { pageSize: 2 })) seen.push(item.contentID);
    assert.deepEqual(seen, [1, 2, 3, 4, 5]);
    assert.equal(requests.length, 3);
    assert.ok(requests.every((r) => r.method === "POST"));
});

test("iterateMedia walks every page", async () => {
    const all = Array.from({ length: 3 }, (_, i) => ({ mediaID: i + 1 }));
    answer = (r) => {
        const u = new URL(r.url, "http://x");
        const size = Number(u.searchParams.get("pageSize")), off = Number(u.searchParams.get("recordOffset"));
        return { status: 200, body: { totalCount: all.length, assetMedias: all.slice(off, off + size) } };
    };
    const seen = [];
    for await (const m of client().assetMethods.iterateMedia(G, { pageSize: 2 })) seen.push(m.mediaID);
    assert.deepEqual(seen, [1, 2, 3]);
    assert.equal(requests.length, 2);
});
