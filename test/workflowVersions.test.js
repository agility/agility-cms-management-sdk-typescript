// The workflow calls on each API version: v3 takes a POST with a JSON body, v1 a GET (a POST for a batch) with a
// query string. A delete is a DELETE on both, with its comment in the body on v3. Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, WorkflowOperationType } = require("../dist");

const GUID = "00000000-d";
const V1 = { dataModelVersion: 1, apiVersion: "v1" };
const V3 = { dataModelVersion: 2, apiVersion: "v3" };

let server;
let baseUrl;
let requests = []; // every call except the data model lookup
let lookups = 0;
let models; // the answers to the data model lookups, in order; the last one repeats
let serves; // the version the API accepts for this instance; the other gets a 409

before(async () => {
    server = http.createServer((req, res) => {
        let raw = "";
        req.on("data", (chunk) => (raw += chunk));
        req.on("end", () => {
            const reply = (status, body) => {
                res.writeHead(status, { "Content-Type": "application/json" });
                res.end(JSON.stringify(body));
            };
            if (req.url.endsWith("/data-model")) return reply(200, models[Math.min(lookups++, models.length - 1)]);
            const url = new URL(req.url, "http://x");
            const [, , version, , , ...rest] = url.pathname.split("/");
            requests.push({ version, method: req.method, path: rest.join("/"), query: url.search, body: raw, type: req.headers["content-type"] });
            if (serves && version !== serves) return reply(409, { statusCode: 409, exceptionMessage: "wrong version for this instance" });
            reply(200, 42);
        });
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
    requests = [];
    lookups = 0;
    models = [V1];
    serves = undefined;
});

const client = (extra = {}) => new ApiClient({ token: "test", baseUrl, ...extra });

/** What a request must be on each version. v3 bodies are compared as JSON, v1 sends no body. */
function assertRequest(actual, version, expected) {
    const { method, path, query = "", body } = expected[version];
    assert.equal(actual.version, version);
    assert.equal(actual.method, method);
    assert.equal(actual.path, path);
    assert.equal(actual.query, query);
    if (body === undefined) {
        assert.equal(actual.body, "");
    } else {
        assert.match(actual.type, /^application\/json/);
        assert.deepEqual(JSON.parse(actual.body), body);
    }
}

const single = [
    ["contentMethods", "publishContent", "item", "publish"],
    ["contentMethods", "unPublishContent", "item", "unpublish"],
    ["contentMethods", "unpublishContent", "item", "unpublish"],
    ["contentMethods", "contentRequestApproval", "item", "request-approval"],
    ["contentMethods", "requestContentApproval", "item", "request-approval"],
    ["contentMethods", "approveContent", "item", "approve"],
    ["contentMethods", "declineContent", "item", "decline"],
    ["pageMethods", "publishPage", "page", "publish"],
    ["pageMethods", "unPublishPage", "page", "unpublish"],
    ["pageMethods", "unpublishPage", "page", "unpublish"],
    ["pageMethods", "pageRequestApproval", "page", "request-approval"],
    ["pageMethods", "requestPageApproval", "page", "request-approval"],
    ["pageMethods", "approvePage", "page", "approve"],
    ["pageMethods", "declinePage", "page", "decline"],
];

/** One case per method: how to call it, and its request on each version. */
const cases = [];
for (const [group, method, kind, verb] of [...single, ["contentMethods", "deleteContent", "item"], ["pageMethods", "deletePage", "page"]]) {
    const path = verb ? `en-us/${kind}/5/${verb}` : `en-us/${kind}/5`;
    const [v1Method, v3Method] = verb ? ["GET", "POST"] : ["DELETE", "DELETE"];
    cases.push({
        name: `${method} with a comment`,
        call: (c) => c[group][method](5, GUID, "en-us", "a & b?", true),
        v1: { method: v1Method, path, query: "?comments=a%20%26%20b%3F" },
        v3: { method: v3Method, path, body: { comments: "a & b?" } },
    });
    for (const none of [null, undefined, ""]) {
        cases.push({
            name: `${method} with ${JSON.stringify(none)} for a comment`,
            call: (c) => c[group][method](5, GUID, "en-us", none, true),
            v1: { method: v1Method, path },
            v3: { method: v3Method, path, body: {} },
        });
    }
}
for (const [group, method, kind, ids] of [
    ["contentMethods", "batchWorkflowContent", "item", "contentIDs"],
    ["pageMethods", "batchWorkflowPages", "page", "pageIDs"],
]) {
    const path = `en-us/${kind}/batch-workflow`;
    for (const operation of ["Publish", "Unpublish", "Approve", "Decline", "RequestApproval"]) {
        cases.push({
            name: `${method} ${operation}`,
            call: (c) => c[group][method]([1, 2], GUID, "en-us", WorkflowOperationType[operation], true),
            v1: { method: "POST", path, query: `?${ids}=1,2&operation=${operation}` },
            v3: { method: "POST", path, body: { [ids]: [1, 2], operation } },
        });
    }
    cases.push({
        name: `${method} with a comment (v1 takes none)`,
        call: (c) => c[group][method]([1, 2], GUID, "en-us", WorkflowOperationType.Publish, true, "a & b"),
        v1: { method: "POST", path, query: `?${ids}=1,2&operation=Publish` },
        v3: { method: "POST", path, body: { [ids]: [1, 2], operation: "Publish", comments: "a & b" } },
    });
}

for (const version of ["v1", "v3"]) {
    test(`pinned ${version}: every workflow method's request`, async (t) => {
        for (const expected of cases) {
            await t.test(expected.name, async () => {
                requests = [];
                assert.deepEqual(await expected.call(client({ apiVersion: version })), [42]);
                assert.equal(requests.length, 1);
                assertRequest(requests[0], version, expected);
                assert.equal(lookups, 0);
            });
        }
    });
}

for (const [from, to, answers] of [["v1", "v3", [V1, V3]], ["v3", "v1", [V3, V1]]]) {
    test(`auto, a 409 on ${from}: every workflow call is sent again as ${to} takes it`, async (t) => {
        for (const expected of cases) {
            await t.test(expected.name, async () => {
                requests = [];
                lookups = 0;
                models = answers;
                serves = to;
                assert.deepEqual(await expected.call(client()), [42]);
                assert.equal(requests.length, 2);
                assertRequest(requests[0], from, expected);
                assertRequest(requests[1], to, expected);
                assert.equal(lookups, 2);
            });
        }
    });
}

test("auto picks the request from the instance's data model", async () => {
    models = [V3];
    await client().contentMethods.publishContent(5, GUID, "en-us", "hi", true);
    models = [V1];
    await client().contentMethods.publishContent(5, GUID, "en-us", "hi", true);
    assert.deepEqual(requests.map((r) => `${r.version} ${r.method}${r.query}`), ["v3 POST", "v1 GET?comments=hi"]);
});

test("a 409 the data model doesn't explain is thrown, with no second workflow call", async () => {
    models = [V3];
    serves = "v1";
    await assert.rejects(client().pageMethods.publishPage(5, GUID, "en-us", null, true), (err) => err.statusCode === 409);
    assert.equal(requests.length, 1);
});
