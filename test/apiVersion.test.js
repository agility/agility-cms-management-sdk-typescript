// The API version an instance's calls use (3.0): `auto` by default, `v1` and `v3` pinned.
// Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, UnsupportedApiVersionError, keepVariants, MAX_IDENTITY_ENTRIES_PER_REQUEST } = require("../dist");

let server;
let baseUrl;
let requests = [];
// How the stub answers: the data model lookup, and every other call (by API version).
let dataModel; // { status, body } or a function returning one
let answer; // (req) => { status, body }

const GUID = "00000000-d";
const WRITE_REFUSAL = { statusCode: 409, exceptionMessage: "v1 is read-only for this instance (test text the SDK must not depend on)" };

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (chunk) => (raw += chunk));
        req.on("end", () => {
            const r = { method: req.method, url: req.url, raw };
            requests.push(r);
            let reply;
            if (req.url === `/api/v1/instance/${GUID}/data-model`) {
                reply = typeof dataModel === "function" ? dataModel() : dataModel;
            } else {
                reply = answer(r);
            }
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
    dataModel = { status: 200, body: { dataModelVersion: 1, apiVersion: "v1" } };
    answer = () => ({ status: 200, body: 42 });
});

const client = (extra = {}) => new ApiClient({ token: "test", baseUrl, ...extra });
const urls = () => requests.map((r) => `${r.method} ${r.url}`);
const lookups = () => requests.filter((r) => r.url.endsWith("/data-model")).length;
const item = { contentID: -1, properties: { referenceName: "scratch", definitionName: "Scratch" }, fields: { title: "t" } };

test("auto on a classic instance: one lookup, then the same v1 requests as 2.x", async () => {
    const c = client();
    await c.contentMethods.saveContentItem(item, GUID, "en-us", true);
    await c.contentMethods.publishContent(5, GUID, "en-us", null, true);
    assert.deepEqual(urls(), [
        `GET /api/v1/instance/${GUID}/data-model`,
        `POST /api/v1/instance/${GUID}/en-us/item`,
        `GET /api/v1/instance/${GUID}/en-us/item/5/publish`,
    ]);
    assert.deepEqual(JSON.parse(requests[1].raw), item);
});

test("auto on a new-data-model instance: reads and writes go to v3", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } };
    const c = client();
    await c.contentMethods.saveContentItem(item, GUID, "en-us", true);
    await c.contentMethods.getContentItem(5, GUID, "en-us");
    await c.contentMethods.deleteContent(5, GUID, "en-us", null, true);
    assert.deepEqual(urls(), [
        `GET /api/v1/instance/${GUID}/data-model`,
        `POST /api/v3/instance/${GUID}/en-us/item`,
        `GET /api/v3/instance/${GUID}/en-us/item/5`,
        `DELETE /api/v3/instance/${GUID}/en-us/item/5`,
    ]);
});

test("every method class of one client shares the answer, and callers at the same time share one lookup", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } };
    const c = client();
    await Promise.all([
        c.contentMethods.getContentItem(1, GUID, "en-us"),
        c.pageMethods.getPage(2, GUID, "en-us"),
        c.modelMethods.getContentModel(3, GUID),
    ]);
    await c.instanceMethods.getLocales(GUID);
    assert.equal(lookups(), 1);
    assert.ok(requests.filter((r) => !r.url.endsWith("/data-model")).every((r) => r.url.startsWith("/api/v3/")));
});

test("an API without the data-model endpoint (404) is classic, and isn't asked again", async () => {
    dataModel = { status: 404, body: {} };
    const c = client();
    await c.contentMethods.getContentItem(1, GUID, "en-us");
    await c.contentMethods.getContentItem(2, GUID, "en-us");
    assert.deepEqual(urls(), [
        `GET /api/v1/instance/${GUID}/data-model`,
        `GET /api/v1/instance/${GUID}/en-us/item/1`,
        `GET /api/v1/instance/${GUID}/en-us/item/2`,
    ]);
});

test("a failed lookup falls back to v1; a write the API refuses is sent again on v3 once the lookup answers", async () => {
    let lookupsSoFar = 0;
    dataModel = () => (++lookupsSoFar === 1 ? { status: 500, body: {} } : { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } });
    answer = (r) => (r.url.startsWith("/api/v1/") ? { status: 409, body: WRITE_REFUSAL } : { status: 200, body: 77 });
    const result = await client().contentMethods.saveContentItem(item, GUID, "en-us", true);
    assert.deepEqual(result, [77]);
    assert.deepEqual(urls(), [
        `GET /api/v1/instance/${GUID}/data-model`,
        `POST /api/v1/instance/${GUID}/en-us/item`,
        `GET /api/v1/instance/${GUID}/data-model`,
        `POST /api/v3/instance/${GUID}/en-us/item`,
    ]);
    assert.equal(requests[3].raw, requests[1].raw);
});

test("a 409 the data model doesn't explain is thrown as it is, with no second send", async () => {
    answer = () => ({ status: 409, body: { statusCode: 409, exceptionMessage: "Model is in use." } });
    await assert.rejects(client().contentMethods.saveContentItem(item, GUID, "en-us", true), (err) => {
        assert.equal(err.innerError.response.status, 409);
        return true;
    });
    assert.deepEqual(urls(), [
        `GET /api/v1/instance/${GUID}/data-model`,
        `POST /api/v1/instance/${GUID}/en-us/item`,
        `GET /api/v1/instance/${GUID}/data-model`,
    ]);
});

test("pinned v1: exactly the 2.x requests, no lookup and no second send on a 409", async () => {
    answer = () => ({ status: 409, body: WRITE_REFUSAL });
    await assert.rejects(client({ apiVersion: "v1" }).contentMethods.saveContentItem(item, GUID, "en-us", true));
    assert.deepEqual(urls(), [`POST /api/v1/instance/${GUID}/en-us/item`]);
});

test("pinned v3: no lookup", async () => {
    await client({ apiVersion: "v3" }).pageMethods.getPage(16, GUID, "en-us");
    assert.deepEqual(urls(), [`GET /api/v3/instance/${GUID}/en-us/page/16`]);
});

test("server calls stay on v1 and never look up a data model", async () => {
    answer = () => ({ status: 200, body: { userID: 1 } });
    await client().serverUserMethods.me(GUID);
    assert.deepEqual(urls(), [`GET /api/v1/users/me`]);
});

test("instanceMethods.getDataModel asks the API each time", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } };
    const c = client();
    assert.deepEqual(await c.instanceMethods.getDataModel(GUID), { dataModelVersion: 2, apiVersion: "v3" });
    dataModel = { status: 404, body: {} };
    assert.deepEqual(await c.instanceMethods.getDataModel(GUID), { dataModelVersion: 1, apiVersion: "v1" });
    assert.equal(lookups(), 2);
});

test("identity lookup and adopt post to the identity routes", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } };
    answer = (r) => ({ status: 200, body: r.url.endsWith("lookup") ? { kind: "item", ids: { "a": 5 }, stored: true } : [{ kind: "item", id: 5, guid: "b", result: "adopted" }] });
    const c = client();
    const found = await c.identityMethods.lookup(GUID, "item", ["a", "c"]);
    assert.deepEqual(found, { kind: "item", ids: { a: 5 }, stored: true });
    const adopted = await c.identityMethods.adopt(GUID, [{ kind: "item", id: 5, guid: "b" }]);
    assert.equal(adopted[0].result, "adopted");
    assert.deepEqual(urls().slice(1), [
        `POST /api/v3/instance/${GUID}/identity/lookup`,
        `POST /api/v3/instance/${GUID}/identity/adopt`,
    ]);
    assert.deepEqual(JSON.parse(requests[1].raw), { kind: "item", guids: ["a", "c"] });
    assert.deepEqual(JSON.parse(requests[2].raw), { items: [{ kind: "item", id: 5, guid: "b" }] });
});

test("identity calls refuse more than the API takes, before sending", async () => {
    const many = Array.from({ length: MAX_IDENTITY_ENTRIES_PER_REQUEST + 1 }, (_, i) => `g${i}`);
    await assert.rejects(client().identityMethods.lookup(GUID, "item", many));
    assert.equal(requests.length, 0);
});

test("variants are sent as given, and left out when the caller leaves them out", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v3" } };
    const c = client();
    const withVariants = { ...item, variants: [{ id: 1, key: "a" }, { key: "b", copyOf: "control", fields: { title: "B" } }] };
    await c.contentMethods.saveContentItem(withVariants, GUID, "en-us", true);
    await c.contentMethods.saveContentItem(item, GUID, "en-us", true);
    assert.deepEqual(JSON.parse(requests[1].raw).variants, withVariants.variants);
    assert.equal("variants" in JSON.parse(requests[2].raw), false);
});

test("keepVariants keeps saved variants by id and key, and is undefined when there are none", () => {
    assert.deepEqual(keepVariants({ variants: [{ id: 1, key: "a", fields: { x: 1 } }, { id: 3, key: "c" }] }), [{ id: 1, key: "a" }, { id: 3, key: "c" }]);
    assert.equal(keepVariants({ variants: [] }), undefined);
    assert.equal(keepVariants({}), undefined);
    assert.equal(keepVariants(null), undefined);
});

test("pinned v2 is refused by the client itself, and nothing is sent", () => {
    assert.throws(() => client({ apiVersion: "v2" }), (err) => err instanceof UnsupportedApiVersionError && /v3/.test(err.message));
    assert.deepEqual(urls(), []);
});

test("an API that still answers v2 is refused with a clear error, with no v1 or v3 call", async () => {
    dataModel = { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } };
    const c = client();
    const clear = (err) => err instanceof UnsupportedApiVersionError && /needs to be updated/.test(err.message);
    await assert.rejects(c.contentMethods.getContentItem(1, GUID, "en-us"), clear);
    await assert.rejects(c.personalizationMethods.listCampaigns(GUID), clear);
    await assert.rejects(c.instanceMethods.getDataModel(GUID), clear);
    assert.ok(requests.every((r) => r.url === `/api/v1/instance/${GUID}/data-model`));
});
