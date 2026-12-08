// Keyed variant changes: upsertItemVariant, removeItemVariant, upsertPageVariant, removePageVariant (PROD-3288).
// Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, Exception, NotFoundError, BadRequestError } = require("../dist");

let server;
let baseUrl;
let requests = [];
let reply;

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
            requests.push({ method: req.method, url: req.url, raw, headers: req.headers });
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
    reply = { status: 200, body: {} };
});

const G = "00000000-u";
const api = (extra = {}) => new ApiClient({ token: "test-token", baseUrl, ...extra });
const changed = {
    variant: { id: 1, key: "a", fields: { title: "New" } },
    versionID: 912,
    batchID: 77,
    diff: { created: false, changedFields: [{ field: "title", before: "Old", after: "New" }] },
};

test("upsertItemVariant PUTs the body to item/{id}/variants/{key} on v2 and returns the answer", async () => {
    reply = { status: 200, body: changed };
    const result = await api().contentMethods.upsertItemVariant(129, "a", { fields: { title: "New" }, description: "for finance" }, G, "en-us");

    assert.equal(requests.length, 1);
    assert.equal(requests[0].method, "PUT");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/item/129/variants/a`);
    assert.equal(requests[0].headers.authorization, "Bearer test-token");
    assert.deepEqual(JSON.parse(requests[0].raw), { fields: { title: "New" }, description: "for finance" });
    assert.equal(result.versionID, 912);
    assert.equal(result.diff.created, false);
    assert.deepEqual(result.diff.changedFields, [{ field: "title", before: "Old", after: "New" }]);
});

test("upsertItemVariant sends copyOf for a new variant, and encodes the key", async () => {
    reply = { status: 200, body: { ...changed, diff: { created: true, changedFields: [] } } };
    const result = await api().contentMethods.upsertItemVariant(129, "ünï key", { copyOf: 2 }, G, "en-us");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/item/129/variants/${encodeURIComponent("ünï key")}`);
    assert.deepEqual(JSON.parse(requests[0].raw), { copyOf: 2 });
    assert.equal(result.diff.created, true);
});

test("upsertItemVariant sends v2 even when apiVersion is v1", async () => {
    await api({ apiVersion: "v1" }).contentMethods.upsertItemVariant(5, "a", {}, G, "en-us");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/item/5/variants/a`);
});

test("removeItemVariant DELETEs item/{id}/variants/{key}", async () => {
    reply = { status: 200, body: { variant: { id: 2, key: "b" }, versionID: 913, batchID: 78, diff: { created: false, removed: true, changedFields: [] } } };
    const result = await api().contentMethods.removeItemVariant(129, "b", G, "en-us");
    assert.equal(requests[0].method, "DELETE");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/item/129/variants/b`);
    assert.equal(result.diff.removed, true);
});

test("an unknown key on remove is a NotFoundError (404) with the API's message", async () => {
    reply = { status: 404, body: { message: "Content item 129 has no variant 'zzz'." } };
    await assert.rejects(() => api().contentMethods.removeItemVariant(129, "zzz", G, "en-us"), (err) => {
        assert.ok(err instanceof Exception);
        assert.equal(err.statusCode, 404);
        assert.ok(err.innerException instanceof NotFoundError || err instanceof NotFoundError || /no variant/.test(JSON.stringify(err.innerException?.message ?? err.message)));
        return true;
    });
});

test("an unknown field on upsert is a 400", async () => {
    reply = { status: 400, body: { message: "Variant 'a' has a field 'nope' that model M does not have." } };
    await assert.rejects(() => api().contentMethods.upsertItemVariant(129, "a", { fields: { nope: 1 } }, G, "en-us"), (err) => {
        assert.equal(err.statusCode, 400);
        return true;
    });
});

test("upsertPageVariant PUTs to page/{id}/variants/{key}", async () => {
    reply = { status: 200, body: { variant: { id: 1, key: "a", title: "New" }, versionID: 55, batchID: 9, diff: { created: false, changedFields: [{ field: "title", before: "Old", after: "New" }] } } };
    const result = await api().pageMethods.upsertPageVariant(14, "a", { title: "New", seo: { metaKeywords: "k" } }, G, "en-us");
    assert.equal(requests[0].method, "PUT");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/page/14/variants/a`);
    assert.deepEqual(JSON.parse(requests[0].raw), { title: "New", seo: { metaKeywords: "k" } });
    assert.equal(result.versionID, 55);
    assert.equal(result.diff.changedFields[0].field, "title");
});

test("removePageVariant DELETEs page/{id}/variants/{key}", async () => {
    reply = { status: 200, body: { variant: { id: 2, key: "b" }, versionID: 56, batchID: 10, diff: { created: false, removed: true, changedFields: [] } } };
    const result = await api().pageMethods.removePageVariant(14, "b", G, "en-us");
    assert.equal(requests[0].method, "DELETE");
    assert.equal(requests[0].url, `/api/v2/instance/${G}/en-us/page/14/variants/b`);
    assert.equal(result.diff.removed, true);
});

test("a dynamic page's refusal is a 400 Exception with the API's message", async () => {
    reply = { status: 400, body: { message: "A dynamic page can't have variants." } };
    await assert.rejects(() => api().pageMethods.upsertPageVariant(14, "a", { title: "x" }, G, "en-us"), (err) => {
        assert.ok(err instanceof Exception);
        assert.equal(err.statusCode, 400);
        return true;
    });
});
