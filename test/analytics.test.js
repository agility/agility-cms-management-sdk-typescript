// Content usage analytics methods (PROD-3288). Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, Exception, BadRequestError, ConflictError, NewDataModelRequiredError, MAX_USAGE_TOP_ROWS } = require("../dist");

let server;
let baseUrl;
let requests = [];
let answer;

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
            const r = { method: req.method, url: req.url, raw, headers: req.headers };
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

const NEW_MODEL = { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } };
const modelThen = (reply) => (r) => (r.url.endsWith("/data-model") ? NEW_MODEL : reply(r));

beforeEach(() => {
    requests = [];
    answer = modelThen(() => ({ status: 200, body: {} }));
});

const G = "00000000-u";
const V2 = `/api/v2/instance/${G}/analytics/usage`;
const client = (extra = {}) => new ApiClient({ token: "test", baseUrl, ...extra }).analyticsMethods;
const calls = () => requests.filter((r) => !r.url.endsWith("/data-model"));

test("every method calls its route on v2 with the token, whatever apiVersion says", async () => {
    const table = [
        ["getUsageTop", [G], "/top"],
        ["getUsageTop", [G, { from: "2026-12-01", to: "2026-12-07", locale: "en-us", type: "page", take: 5 }], "/top?from=2026-12-01&to=2026-12-07&locale=en-us&type=page&take=5"],
        ["getUsageItem", [G, 129], "/item/129"],
        ["getUsageItem", [G, 129, { from: "2026-12-01", to: "2026-12-07", locale: "fr-ca" }], "/item/129?from=2026-12-01&to=2026-12-07&locale=fr-ca"],
        ["getUsagePage", [G, 14], "/page/14"],
        ["getUsagePage", [G, 14, { to: "2026-12-07" }], "/page/14?to=2026-12-07"],
        ["getUsageSummary", [G], "/summary"],
        ["getUsageSummary", [G, { from: "2026-12-01" }], "/summary?from=2026-12-01"],
    ];
    for (const apiVersion of ["auto", "v1", "v2"]) {
        for (const [method, args, path] of table) {
            requests = [];
            await client({ apiVersion })[method](...args);
            const sent = calls();
            assert.equal(sent.length, 1, `${method} (${apiVersion}) sent one call`);
            assert.equal(sent[0].method, "GET", method);
            assert.equal(sent[0].url, `${V2}${path}`, method);
            assert.equal(sent[0].headers.authorization, "Bearer test");
            assert.equal(sent[0].raw, "", "a read has no body");
        }
    }
});

test("getUsageTop with no query sends no query string, so the API's defaults apply (30 days, all types, 20 rows)", async () => {
    await client().getUsageTop(G);
    assert.equal(calls()[0].url, `${V2}/top`);
});

test("getUsageTop keeps take within 1 to 100 and leaves it out when not given", async () => {
    assert.equal(MAX_USAGE_TOP_ROWS, 100);
    await client().getUsageTop(G, { take: 9999 });
    assert.equal(calls()[0].url, `${V2}/top?take=100`);
    requests = [];
    await client().getUsageTop(G, { take: 0 });
    assert.equal(calls()[0].url, `${V2}/top?take=1`);
    requests = [];
    await client().getUsageTop(G, { take: -5 });
    assert.equal(calls()[0].url, `${V2}/top?take=1`);
    requests = [];
    await client().getUsageTop(G, { take: 100 });
    assert.equal(calls()[0].url, `${V2}/top?take=100`);
    requests = [];
    await client().getUsageTop(G, { type: "list" });
    assert.equal(calls()[0].url, `${V2}/top?type=list`);
});

test("empty strings are left out, and the summary sends no locale", async () => {
    await client().getUsageItem(G, 5, { from: "", locale: "" });
    assert.equal(calls()[0].url, `${V2}/item/5`);
    requests = [];
    await client().getUsageSummary(G, { from: "2026-12-01", to: "2026-12-02", locale: "en-us" });
    assert.equal(calls()[0].url, `${V2}/summary?from=2026-12-01&to=2026-12-02`);
});

test("responses come back as the API gave them", async () => {
    const body = {
        window: { from: "2026-11-08", to: "2026-12-07", days: 30 }, locale: null, type: null, take: 20, generatedUtc: "2026-12-07T10:00:00Z",
        items: [{ rank: 1, type: "page", key: "path:/home", id: null, title: null, requests: 10, bytes: 100, cachedRequests: 9, originRequests: 1, cacheHitRatio: 0.9, aiCrawlerRequests: 0, aiAssistantRequests: 1, aiShare: 0.1 }],
    };
    answer = modelThen(() => ({ status: 200, body }));
    const top = await client().getUsageTop(G);
    assert.deepEqual(top, body);
    assert.equal(top.items[0].key, "path:/home");
});

test("400 (a bad window, take, type or locale) is a BadRequestError carrying the API's message", async () => {
    const message = "The window can't be longer than 400 days; from 2025-01-01 to 2026-12-07 is 706.";
    answer = modelThen(() => ({ status: 400, body: { statusCode: 400, exceptionMessage: message } }));
    for (const call of [
        () => client().getUsageTop(G, { from: "2025-01-01", to: "2026-12-07" }),
        () => client().getUsageItem(G, 1, { locale: "xx" }),
        () => client().getUsagePage(G, 1),
        () => client().getUsageSummary(G),
    ]) {
        await assert.rejects(call(), (err) => err instanceof BadRequestError && err instanceof Exception && err.statusCode === 400 && /400 days/.test(err.message));
    }
});

test("503 (no analytics in this environment, or it can't be reached) is an Exception with status 503", async () => {
    answer = modelThen(() => ({ status: 503, body: { statusCode: 503, exceptionMessage: "Analytics is not configured for this environment." } }));
    await assert.rejects(client().getUsageSummary(G), (err) => {
        assert.ok(err instanceof Exception);
        assert.equal(err.statusCode, 503);
        assert.match(err.message, /not configured/);
        return true;
    });
    // a 503 is not retried as an API-version problem
    assert.equal(calls().length, 1);
});

test("a 409 from the API (Classic instance) is a ConflictError", async () => {
    answer = modelThen(() => ({ status: 409, body: { statusCode: 409, exceptionMessage: "This instance uses the classic data model. Use API v1 for it." } }));
    await assert.rejects(client({ apiVersion: "v2" }).getUsageTop(G), (err) => err instanceof ConflictError && /classic data model/.test(err.message));
});

test("a Classic instance is refused before any request to the usage routes", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 1, apiVersion: "v1" } } : { status: 200, body: {} });
    const a = client();
    await assert.rejects(a.getUsageTop(G), (err) => {
        assert.ok(err instanceof NewDataModelRequiredError);
        assert.ok(err instanceof Exception);
        assert.match(err.message, /new data model/);
        return true;
    });
    await assert.rejects(a.getUsageItem(G, 1), NewDataModelRequiredError);
    await assert.rejects(a.getUsagePage(G, 1), NewDataModelRequiredError);
    await assert.rejects(a.getUsageSummary(G), NewDataModelRequiredError);
    assert.equal(calls().length, 0, "no usage route was called");
    assert.equal(requests.length, 1, "the data model was asked once and remembered");
});

test("an API without the data-model endpoint (404) is Classic, so the usage routes are refused", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 404, body: {} } : { status: 200, body: {} });
    await assert.rejects(client().getUsageSummary(G), NewDataModelRequiredError);
    assert.equal(calls().length, 0);
});

test("apiVersion v1 does not turn a new data model instance away: the call still goes on v2", async () => {
    await client({ apiVersion: "v1" }).getUsageSummary(G);
    assert.equal(calls()[0].url, `${V2}/summary`);
});

test("when the data model lookup fails the call goes on and the API answers", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 500, body: {} } : { status: 409, body: { message: "This instance uses the classic data model." } });
    await assert.rejects(client().getUsageTop(G), ConflictError);
    assert.equal(calls().length, 1);
});
