// A revision on every experience, expectedRevision on a save, a retry key on a create (PROD-3288).
// Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, ConflictError } = require("../dist");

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

const G = "00000000-u";
const client = () => new ApiClient({ token: "test", baseUrl }).personalizationMethods;
const calls = () => requests.filter((r) => !r.url.endsWith("/data-model"));
const posts = () => calls().filter((r) => r.method === "POST").map((r) => JSON.parse(r.raw));
const STALE = "This experience changed since you read it. Read it again and reapply your change.";

const stored = (revision, extra = {}) => ({
    experienceID: 38, name: "Hero test", referenceKey: "hero-test", description: "d", type: "personalization", targetType: null, status: "draft",
    priority: 1, trafficPercent: 100, baselineContentID: 129, campaignID: null, conversionKey: null, revision,
    variants: [{ experienceVariantID: 1, contentID: 129, variantKey: "b", name: "B", audienceID: 3, weight: null, sortOrder: 0 }], rules: [], ...extra,
});

/** A fake API that holds one experience and checks expectedRevision as the real one does. */
function fakeApi(opts = {}) {
    const state = { revision: "0000000000000100", row: stored("0000000000000100"), saves: 0, beforeSave: null };
    answer = (r) => {
        if (r.url.endsWith("/data-model")) return { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } };
        if (r.method === "GET") return { status: 200, body: { ...state.row, revision: state.revision } };
        const body = JSON.parse(r.raw);
        if (state.beforeSave) { const f = state.beforeSave; state.beforeSave = null; f(state); }
        if (body.expectedRevision && body.expectedRevision.toUpperCase() !== state.revision) {
            return { status: 409, body: { message: STALE, currentRevision: state.revision } };
        }
        state.saves++;
        state.row = { ...state.row, ...body };
        delete state.row.expectedRevision;
        state.revision = (BigInt("0x" + state.revision) + 1n).toString(16).toUpperCase().padStart(16, "0");
        return { status: 200, body: { ...state.row, revision: state.revision } };
    };
    return state;
}

beforeEach(() => { requests = []; });

test("updateExperience sends the revision it read as expectedRevision", async () => {
    fakeApi();
    const saved = await client().updateExperience(G, 38, { name: "Renamed" });
    assert.equal(posts()[0].expectedRevision, "0000000000000100");
    assert.equal(saved.name, "Renamed");
    assert.equal(saved.revision, "0000000000000101");
});

test("a change made between the read and the save is a ConflictError, nothing is overwritten, and there is no retry by default", async () => {
    const api = fakeApi();
    api.beforeSave = (s) => { s.row = { ...s.row, priority: 9 }; s.revision = "0000000000000200"; }; // someone else saved
    await assert.rejects(client().updateExperience(G, 38, { name: "Renamed" }), (err) => {
        assert.ok(err instanceof ConflictError);
        assert.match(err.message, /changed since you read it/);
        assert.equal(err.responseData.currentRevision, "0000000000000200");
        return true;
    });
    assert.equal(api.saves, 0, "the stale save wrote nothing");
    assert.equal(api.row.name, "Hero test");
    assert.equal(calls().length, 2, "one read, one save, no retry");
});

test("retryOnConflict reads again, reapplies the change on the new state and saves once", async () => {
    const api = fakeApi();
    api.beforeSave = (s) => { s.row = { ...s.row, priority: 9 }; s.revision = "0000000000000200"; };
    const saved = await client().updateExperience(G, 38, { name: "Renamed" }, { retryOnConflict: true });
    assert.equal(calls().length, 4, "read, save (refused), read, save");
    assert.equal(posts()[1].expectedRevision, "0000000000000200", "the retry uses the fresh revision");
    assert.equal(saved.name, "Renamed");
    assert.equal(saved.priority, 9, "the other writer's change is kept, the retried change is on top");
});

test("retryOnConflict retries once at most", async () => {
    fakeApi();
    let n = 0;
    const inner = answer;
    answer = (r) => (r.method === "POST" && !r.url.endsWith("/data-model")
        ? (n++, { status: 409, body: { message: STALE, currentRevision: "00000000000003" + n } }) : inner(r));
    await assert.rejects(client().updateExperience(G, 38, { name: "x" }, { retryOnConflict: true }), ConflictError);
    assert.equal(calls().length, 4);
});

test("retryOnConflict does not retry a 409 that is not a revision conflict", async () => {
    fakeApi();
    const inner = answer;
    answer = (r) => (r.method === "POST" && !r.url.endsWith("/data-model")
        ? { status: 409, body: { message: "Another experience has that name." } } : inner(r));
    await assert.rejects(client().updateExperience(G, 38, { name: "taken" }, { retryOnConflict: true }), (err) => err instanceof ConflictError && /that name/.test(err.message));
    assert.equal(calls().length, 2);
});

test("two simultaneous updates from the same revision: exactly one wins, the other gets ConflictError", async () => {
    const api = fakeApi();
    const c = client();
    // both workers read revision 100 (how the two reads interleave with the saves is not what is under test), then save together
    const results = await Promise.allSettled([
        c.updateExperience(G, 38, { name: "A", expectedRevision: "0000000000000100" }),
        c.updateExperience(G, 38, { priority: 7, expectedRevision: "0000000000000100" }),
    ]);
    // the fake API answers one request at a time, as the real one does under its lock
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const lost = results.find((r) => r.status === "rejected");
    assert.ok(lost.reason instanceof ConflictError);
    assert.equal(api.saves, 1);
});

test("expectedRevision in changes wins over the one read, and a retry drops it", async () => {
    const api = fakeApi();
    await assert.rejects(client().updateExperience(G, 38, { name: "x", expectedRevision: "0000000000000001" }), ConflictError);
    assert.equal(posts()[0].expectedRevision, "0000000000000001");
    requests = [];
    const saved = await client().updateExperience(G, 38, { name: "x", expectedRevision: "0000000000000001" }, { retryOnConflict: true });
    assert.equal(posts()[1].expectedRevision, "0000000000000100");
    assert.equal(saved.name, "x");
    assert.equal(api.saves, 1);
});

test("against an API that sends no revision the save carries no expectedRevision", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } }
        : r.method === "GET" ? { status: 200, body: stored(undefined) } : { status: 200, body: stored(undefined, JSON.parse(r.raw)) });
    await client().updateExperience(G, 38, { name: "x" });
    assert.equal("expectedRevision" in posts()[0], false);
});

test("saveExperience sends clientRequestID on a create, and a retry with the same key returns the first experience", async () => {
    const made = [];
    answer = (r) => {
        if (r.url.endsWith("/data-model")) return { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } };
        const body = JSON.parse(r.raw);
        let row = made.find((m) => m.key === body.clientRequestID);
        if (!row) { row = { key: body.clientRequestID, experienceID: 100 + made.length, name: body.name }; made.push(row); }
        return { status: 200, body: { experienceID: row.experienceID, name: row.name } };
    };
    const c = client();
    const first = await c.saveExperience(G, { name: "A/B", type: "experiment", clientRequestID: "run-41:step-3" });
    const retry = await c.saveExperience(G, { name: "A/B", type: "experiment", clientRequestID: "run-41:step-3" });
    const other = await c.saveExperience(G, { name: "A/B 2", type: "experiment", clientRequestID: "run-41:step-4" });
    assert.equal(posts()[0].clientRequestID, "run-41:step-3");
    assert.equal(retry.experienceID, first.experienceID);
    assert.notEqual(other.experienceID, first.experienceID);
});
