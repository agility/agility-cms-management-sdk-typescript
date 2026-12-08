// Personalization methods (PROD-3288). Run with `npm test` (builds first, then runs against dist/).
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { ApiClient, Exception, ConflictError, BadRequestError, NotFoundError, PermissionDeniedError, NewDataModelRequiredError } = require("../dist");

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

beforeEach(() => {
    requests = [];
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 200, body: {} });
});

const G = "00000000-u";
const V2 = `/api/v2/instance/${G}`;
const client = (extra = {}) => new ApiClient({ token: "test", baseUrl, ...extra }).personalizationMethods;
const calls = () => requests.filter((r) => !r.url.endsWith("/data-model"));

test("every method calls its route on v2 with the token, whatever apiVersion says", async () => {
    // [method, args, expected HTTP method, expected path after the instance]
    const table = [
        ["listExperiences", [G], "GET", "/experiences/paged?skip=0&take=50&include=target"],
        ["getAllExperiences", [G, { status: "active" }], "GET", "/experiences?status=active"],
        ["getExperience", [G, 7, "en-us"], "GET", "/experiences/7?include=placements&locale=en-us"],
        ["getExperienceConflicts", [G, { baselineContentID: 5, pageID: 3, exceptExperienceID: 9, locale: "en-us", type: "visibility", zoneName: "main" }], "GET",
            "/experiences/conflicts?baselineContentID=5&pageID=3&exceptExperienceID=9&locale=en-us&type=visibility&zoneName=main"],
        ["getRunningTests", [G, { contentID: 129, pageID: 14 }], "GET", "/experiences/running-tests?contentID=129&pageID=14"],
        ["getRunningTests", [G, { contentID: 129 }], "GET", "/experiences/running-tests?contentID=129"],
        ["saveExperience", [G, { name: "x", type: "experiment" }], "POST", "/experiences"],
        ["startExperience", [G, 7, "en-us"], "POST", "/experiences/7/start?locale=en-us"],
        ["pauseExperience", [G, 7], "POST", "/experiences/7/pause"],
        ["endExperience", [G, 7], "POST", "/experiences/7/end"],
        ["promoteExperience", [G, 7, "b"], "POST", "/experiences/7/promote"],
        ["deleteExperience", [G, 7], "DELETE", "/experiences/7"],
        ["getExperienceResults", [G, 7, { from: "2026-12-01", to: "2026-12-07", conversionKey: "signup" }], "GET", "/analytics/experiences/7/results?from=2026-12-01&to=2026-12-07&conversionKey=signup"],
        ["getExperienceConversionKeys", [G, 7, { from: "2026-12-01" }], "GET", "/analytics/experiences/7/results/conversion-keys?from=2026-12-01"],
        ["getExperiencesSummary", [G, { to: "2026-12-07" }], "GET", "/analytics/experiences/summary?to=2026-12-07"],
        ["getPageEngagement", [G, 14], "GET", "/analytics/engagement/page/14"],
        ["getItemEngagement", [G, 129], "GET", "/analytics/engagement/item/129"],
        ["getExperiencesManifest", [G, "en-us"], "GET", "/en-us/experiences/manifest"],
        ["getExperiencesManifest", [G, "en-us", "preview"], "GET", "/en-us/experiences/manifest?mode=preview"],
        ["listAudiences", [G], "GET", "/audiences"],
        ["getAudienceRulesSchema", [G], "GET", "/audiences/schema"],
        ["getAudience", [G, 4], "GET", "/audiences/4"],
        ["saveAudience", [G, { name: "a" }], "POST", "/audiences"],
        ["deleteAudience", [G, 4], "DELETE", "/audiences/4"],
        ["listCampaigns", [G], "GET", "/campaigns"],
        ["getCampaign", [G, 2], "GET", "/campaigns/2"],
        ["saveCampaign", [G, { name: "c" }], "POST", "/campaigns"],
        ["deleteCampaign", [G, 2], "DELETE", "/campaigns/2"],
    ];
    for (const apiVersion of ["auto", "v1", "v2"]) {
        for (const [method, args, verb, path] of table) {
            requests = [];
            await client({ apiVersion })[method](...args);
            const sent = calls();
            assert.equal(sent.length, 1, `${method} (${apiVersion}) sent one call`);
            assert.equal(sent[0].method, verb, method);
            assert.equal(sent[0].url, `${V2}${path}`, method);
            assert.equal(sent[0].headers.authorization, "Bearer test");
        }
    }
});

test("bodies: save methods send the request as given, promote sends the variant key", async () => {
    const experience = { name: "Hero test", type: "experiment", baselineContentID: 5, controlWeight: 50, variants: [{ variantKey: "b", weight: 50 }] };
    await client().saveExperience(G, experience);
    assert.deepEqual(JSON.parse(calls()[0].raw), experience);

    requests = [];
    await client().promoteExperience(G, 7, "control");
    assert.deepEqual(JSON.parse(calls()[0].raw), { variantKey: "control" });

    requests = [];
    const rules = { version: 1, match: "all", rules: [{ type: "visitor", op: "eq", value: "returning" }] };
    await client().saveAudience(G, { name: "Returning", rules });
    assert.deepEqual(JSON.parse(calls()[0].raw), { name: "Returning", rules });
});

test("promoteExperience needs a winner and sends nothing without one", async () => {
    await assert.rejects(client().promoteExperience(G, 7, ""), /needs winnerVariantKey/);
    assert.equal(calls().length, 0);
});

test("responses come back as the API gave them", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } }
        : { status: 200, body: { experienceID: 7, status: "active", variants: [], rules: [] } });
    const e = await client().startExperience(G, 7);
    assert.equal(e.experienceID, 7);
    assert.equal(e.status, "active");
});

test("listExperiences sends the filters, the paging and the default include", async () => {
    answer = () => ({ status: 200, body: { items: [], totalCount: 0, skip: 10, take: 5, typeCounts: { experiment: 2 } } });
    const page = await client({ apiVersion: "v2" }).listExperiences(G, {
        status: "active", type: "experiment", baselineContentID: 5, pageID: 3, campaignID: 2, withoutCampaign: true,
        search: "hero", sort: "name", direction: "desc", locale: "en-us",
    }, 10, 5);
    assert.deepEqual(page.typeCounts, { experiment: 2 });
    const url = new URL(calls()[0].url, "http://x");
    assert.equal(url.pathname, `${V2}/experiences/paged`);
    assert.deepEqual(Object.fromEntries(url.searchParams), {
        status: "active", type: "experiment", baselineContentID: "5", pageID: "3", campaignID: "2", withoutCampaign: "true",
        search: "hero", sort: "name", direction: "desc", skip: "10", take: "5", include: "target", locale: "en-us",
    });
});

test("listExperiences keeps take within 1 to 500 and skip at 0 or more", async () => {
    await client({ apiVersion: "v2" }).listExperiences(G, {}, -4, 9999);
    assert.match(calls()[0].url, /skip=0&take=500/);
    requests = [];
    await client({ apiVersion: "v2" }).listExperiences(G, {}, 0, 0);
    assert.match(calls()[0].url, /take=1&/);
});

test("iterateExperiences walks every page and stops after the last", async () => {
    const all = Array.from({ length: 5 }, (_, i) => ({ experienceID: i + 1 }));
    answer = (r) => {
        const u = new URL(r.url, "http://x");
        const skip = Number(u.searchParams.get("skip"));
        const take = Number(u.searchParams.get("take"));
        return { status: 200, body: { items: all.slice(skip, skip + take), totalCount: all.length, skip, take } };
    };
    const seen = [];
    for await (const e of client({ apiVersion: "v2" }).iterateExperiences(G, { status: "active" }, { pageSize: 2 })) seen.push(e.experienceID);
    assert.deepEqual(seen, [1, 2, 3, 4, 5]);
    assert.equal(calls().length, 3);
    assert.ok(calls().every((r) => r.url.includes("status=active")));
});

test("iterateExperiences with nothing makes one request and yields nothing", async () => {
    answer = () => ({ status: 200, body: { items: [], totalCount: 0, skip: 0, take: 100 } });
    const seen = [];
    for await (const e of client({ apiVersion: "v2" }).iterateExperiences(G)) seen.push(e);
    assert.equal(seen.length, 0);
    assert.equal(calls().length, 1);
});

test("a 409 on start is a ConflictError carrying the API's message that names the blocker", async () => {
    const message = "Experience 'Spring hero test' (experiment, active) already runs on this component, so this one can't start.";
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } }
        : { status: 409, body: { statusCode: 409, exceptionMessage: message } });
    await assert.rejects(client().startExperience(G, 8, "en-us"), (err) => {
        assert.ok(err instanceof ConflictError);
        assert.ok(err instanceof Exception);
        assert.equal(err.statusCode, 409);
        assert.equal(err.apiMessage, message);
        assert.match(err.message, /Spring hero test/);
        return true;
    });
    // a business 409 is not retried as an API-version problem
    assert.equal(calls().length, 1);
});

test("a 409 on resuming (start of a paused experience) is the same ConflictError", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } }
        : { status: 409, body: { message: "A paused experience on this page holds it." } });
    await assert.rejects(client().startExperience(G, 8), (err) => err instanceof ConflictError && /holds it/.test(err.message));
});

test("other refusals are the SDK's classes: 400 and 403 (personalization off)", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 400, body: { message: "bad rules at $.rules[0]" } });
    await assert.rejects(client().saveAudience(G, { name: "x" }), (err) => err instanceof BadRequestError && /\$\.rules\[0\]/.test(err.message));
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 403, body: { message: "Personalization isn't turned on for this instance." } });
    await assert.rejects(client().listAudiences(G), (err) => err instanceof PermissionDeniedError && /isn't turned on/.test(err.message));
});

test("a Classic instance is refused before any personalization request", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 1, apiVersion: "v1" } } : { status: 200, body: {} });
    const p = client();
    await assert.rejects(p.listAudiences(G), (err) => {
        assert.ok(err instanceof NewDataModelRequiredError);
        assert.ok(err instanceof Exception);
        assert.match(err.message, /new data model/);
        return true;
    });
    await assert.rejects(p.startExperience(G, 1), NewDataModelRequiredError);
    await assert.rejects(p.deleteCampaign(G, 1), NewDataModelRequiredError);
    assert.equal(calls().length, 0, "no personalization route was called");
    assert.equal(requests.length, 1, "the data model was asked once and remembered");
});

test("an API without the data-model endpoint (404) is Classic, so personalization is refused", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 404, body: {} } : { status: 200, body: {} });
    await assert.rejects(client().getExperience(G, 1), NewDataModelRequiredError);
    assert.equal(calls().length, 0);
});

test("apiVersion v1 does not turn a new data model instance away: the call still goes on v2", async () => {
    await client({ apiVersion: "v1" }).listCampaigns(G);
    assert.equal(calls()[0].url, `${V2}/campaigns`);
});

test("when the data model lookup fails the call goes on and the API answers", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 500, body: {} }
        : { status: 409, body: { message: "This instance is on the classic data model." } });
    await assert.rejects(client().listAudiences(G), ConflictError);
    assert.equal(calls().length, 1);
});

// --- updateExperience ---

const STORED = {
    experienceID: 38, name: "Hero test", referenceKey: "hero-test", description: "keep me", type: "experiment", targetType: null, status: "draft",
    priority: 3, startDate: "2026-12-10T00:00:00Z", endDate: "2026-12-20T00:00:00Z", trafficPercent: 80, controlWeight: 34,
    baselineContentID: 129, pageID: null, zoneName: null, campaignID: 4, conversionKey: "signup", createdDate: "2026-12-01T00:00:00Z",
    variants: [
        { experienceVariantID: 1, contentID: 129, variantKey: "b", name: "B", audienceID: null, weight: 33, sortOrder: 0 },
        { experienceVariantID: 2, contentID: 129, variantKey: "c", name: null, audienceID: null, weight: 33, sortOrder: 1 },
    ],
    rules: [{ experienceRuleID: 9, audienceID: 5, action: null, sortOrder: 0 }],
};
const updateAnswer = (r) => {
    if (r.url.endsWith("/data-model")) return { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } };
    if (r.method === "GET") return { status: 200, body: STORED };
    return { status: 200, body: { ...STORED, ...JSON.parse(r.raw) } };
};

test("updateExperience reads, then posts the merged body: unchanged fields survive, the changed one changes", async () => {
    answer = updateAnswer;
    const saved = await client().updateExperience(G, 38, { name: "Renamed" });
    const sent = calls();
    assert.equal(sent.length, 2);
    assert.equal(sent[0].method, "GET");
    assert.equal(sent[0].url, `${V2}/experiences/38?include=placements`);
    assert.equal(sent[1].method, "POST");
    assert.equal(sent[1].url, `${V2}/experiences`);
    assert.deepEqual(JSON.parse(sent[1].raw), {
        experienceID: 38, name: "Renamed", referenceKey: "hero-test", description: "keep me", type: "experiment",
        priority: 3, startDate: "2026-12-10T00:00:00Z", endDate: "2026-12-20T00:00:00Z", trafficPercent: 80, controlWeight: 34,
        baselineContentID: 129, pageID: null, zoneName: null, campaignID: 4, conversionKey: "signup",
        variants: [{ variantKey: "b", name: "B", audienceID: null, weight: 33 }, { variantKey: "c", name: null, audienceID: null, weight: 33 }],
        rules: [{ audienceID: 5, action: "show" }],
    });
    assert.equal(saved.name, "Renamed");
    assert.equal(saved.priority, 3);
});

test("updateExperience: null clears a nullable field, undefined keeps it, variants replaces the list, experienceID can't move", async () => {
    answer = updateAnswer;
    await client().updateExperience(G, 38, { description: null, endDate: null, campaignID: null, conversionKey: null, startDate: undefined, variants: [{ variantKey: "b", weight: 66 }], experienceID: 99 });
    const body = JSON.parse(calls()[1].raw);
    assert.equal(body.description, null);
    assert.equal(body.endDate, null);
    assert.equal(body.campaignID, null);
    assert.equal(body.conversionKey, null);
    assert.equal(body.startDate, "2026-12-10T00:00:00Z");
    assert.deepEqual(body.variants, [{ variantKey: "b", weight: 66 }]);
    assert.equal(body.experienceID, 38);
    assert.equal(body.priority, 3);
});

test("updateExperience keeps a page experience a page experience", async () => {
    answer = (r) => (r.method === "GET" && !r.url.endsWith("/data-model")
        ? { status: 200, body: { ...STORED, targetType: "page", baselineContentID: null, pageID: 14 } } : updateAnswer(r));
    await client().updateExperience(G, 38, { priority: 1 });
    const body = JSON.parse(calls()[1].raw);
    assert.equal(body.target, "page");
    assert.equal(body.pageID, 14);
    assert.equal(body.priority, 1);
});

test("updateExperience: a 404 on the read is a NotFoundError and nothing is saved", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 404, body: { message: "Experience 38 not found." } });
    await assert.rejects(client().updateExperience(G, 38, { name: "x" }), NotFoundError);
    assert.equal(calls().length, 1);
});

test("updateExperience: a 409 on the save is a ConflictError carrying the API's message", async () => {
    answer = (r) => (r.method === "POST" && !r.url.endsWith("/data-model")
        ? { status: 409, body: { message: "An experience named 'Renamed' already exists." } } : updateAnswer(r));
    await assert.rejects(client().updateExperience(G, 38, { name: "Renamed" }), (err) => err instanceof ConflictError && /already exists/.test(err.message));
    assert.equal(calls().length, 2);
});

test("updateExperience: a Classic instance is refused before any request", async () => {
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 1, apiVersion: "v1" } } : { status: 200, body: {} });
    await assert.rejects(client().updateExperience(G, 38, { name: "x" }), NewDataModelRequiredError);
    assert.equal(calls().length, 0);
});

test("getRunningTests returns the tests as the API sent them, and results carry the change markers", async () => {
    const tests = [{ experienceID: 7, name: "Hero test", status: "active", reason: "item", contentID: 129, pageID: null }];
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 200, body: tests });
    assert.deepEqual(await client().getRunningTests(G, { contentID: 129 }), tests);

    const results = { experienceID: 7, experienceType: "experiment", status: "no-data", arms: [], changes: [{ at: "2026-12-09T10:00:00Z", contentID: 129, pageID: null, versionID: 6, languageCode: "en-us", authorID: 3 }] };
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 200, body: results });
    const got = await client().getExperienceResults(G, 7);
    assert.equal(got.changes.length, 1);
    assert.equal(got.changes[0].versionID, 6);
});

test("a save that changes a running A/B test's setup is a ConflictError carrying the API's sentence", async () => {
    const sentence = "End this test and start a new one to change its variants, weights, traffic or goal.";
    answer = (r) => (r.url.endsWith("/data-model") ? { status: 200, body: { dataModelVersion: 2, apiVersion: "v2" } } : { status: 409, body: { message: sentence } });
    await assert.rejects(() => client().saveExperience(G, { experienceID: 7, name: "x", type: "experiment" }), (e) => {
        assert.ok(e instanceof ConflictError);
        assert.equal(e.statusCode, 409);
        assert.ok(e.message.includes(sentence) || String(e.apiMessage).includes(sentence));
        return true;
    });
});
