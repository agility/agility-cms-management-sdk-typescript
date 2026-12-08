// getAudienceRulesSchema and the audience rule types (PROD-3288). The types themselves are checked at compile time
// by test/types/audienceRules.types.ts, which `npm test` compiles.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, BadRequestError } = require("../dist");

let server;
let baseUrl;
let requests = [];
let reply;

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (c) => (raw += c));
        req.on("end", () => {
            requests.push({ method: req.method, url: req.url, raw });
            const r = req.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : reply;
            res.writeHead(r.status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(r.body));
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const G = "00000000-u";
const client = () => new ApiClient({ token: "test", baseUrl }).personalizationMethods;
const calls = () => requests.filter((r) => !r.url.endsWith("/data-model"));

test("getAudienceRulesSchema reads audiences/schema and returns the schema as served", async () => {
    requests = [];
    const schema = { $schema: "http://json-schema.org/draft-07/schema#", type: "object", "x-maxDepth": 3, "x-conditionTypes": { country: { operators: ["eq", "neq", "in", "notIn"], key: "not used", requiresConsent: false } } };
    reply = { status: 200, body: schema };
    const got = await client().getAudienceRulesSchema(G);
    assert.deepEqual(got, schema);
    assert.equal(calls().length, 1);
    assert.equal(calls()[0].method, "GET");
    assert.match(calls()[0].url, /\/api\/v2\/instance\/00000000-u\/audiences\/schema$/);
});

test("a rejected audience carries the API's path-by-path message", async () => {
    requests = [];
    const message = 'rules.rules[1].op: "contains" is not allowed for country; use one of: eq, neq, in, notIn.';
    reply = { status: 400, body: { statusCode: 400, exceptionMessage: message } };
    await assert.rejects(
        client().saveAudience(G, { name: "x", rules: { version: 1, match: "all", rules: [{ type: "country", op: "contains", value: "C" }] } }),
        (err) => err instanceof BadRequestError && String(err.message).includes('is not allowed for country; use one of: eq, neq, in, notIn'),
    );
});
