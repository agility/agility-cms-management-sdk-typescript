// Compile-time checks for the audience rule types (PROD-3288). `npm test` runs `tsc -p test/types`: every
// `@ts-expect-error` line must be an error, and every other line must compile.
import type { AudienceCondition, AudienceRules } from "../../src";

const good: AudienceRules = {
    version: 1,
    match: "all",
    rules: [
        { type: "country", op: "in", values: ["CA", "US"] },
        { type: "device", op: "eq", value: "mobile" },
        { type: "campaign", key: "utm_campaign", op: "contains", value: "spring" },
        { type: "trait", key: "seats", op: "gte", value: 50 },
        { type: "trait", key: "loggedIn", op: "eq", value: true },
        { type: "query", key: "ref", op: "exists" },
        { type: "dateTime", op: "after", value: "2026-12-25T00:00:00Z" },
        {
            match: "any",
            rules: [
                { type: "visitor", op: "eq", value: "returning" },
                { match: "all", rules: [{ type: "language", op: "startsWith", value: "en" }, { type: "referrer", op: "contains", value: "google" }] },
            ],
        },
    ],
};
void good;

// the operator must belong to the type
// @ts-expect-error contains is not an operator of country
const a: AudienceCondition = { type: "country", op: "contains", value: "C" };
// @ts-expect-error visitor takes eq only
const b: AudienceCondition = { type: "visitor", op: "neq", value: "new" };
// the value must fit the type
// @ts-expect-error device values are mobile, tablet or desktop
const c: AudienceCondition = { type: "device", op: "eq", value: "watch" };
// @ts-expect-error gt takes a number
const d: AudienceCondition = { type: "trait", key: "seats", op: "gt", value: "50" };
// @ts-expect-error in takes values, not value
const e: AudienceCondition = { type: "country", op: "in", value: "CA" };
// @ts-expect-error values can't be empty
const f: AudienceCondition = { type: "country", op: "in", values: [] };
// @ts-expect-error exists takes no value
const g: AudienceCondition = { type: "query", key: "ref", op: "exists", value: "x" };
// the key rules
// @ts-expect-error a campaign key is a utm_ field
const h: AudienceCondition = { type: "campaign", key: "gclid", op: "exists" };
// @ts-expect-error a query condition needs its parameter name
const i: AudienceCondition = { type: "query", op: "exists" };
// @ts-expect-error country takes no key
const j: AudienceCondition = { type: "country", key: "x", op: "eq", value: "CA" };
// @ts-expect-error an unknown type
const k: AudienceCondition = { type: "weather", op: "eq", value: "rain" };
// @ts-expect-error a group needs a rule
const l: AudienceRules = { version: 1, match: "all", rules: [] };
// @ts-expect-error groups nest to three levels
const m: AudienceRules = { version: 1, match: "all", rules: [{ match: "all", rules: [{ match: "all", rules: [{ match: "all", rules: [{ type: "country", op: "eq", value: "CA" }] }] }] }] };
void [a, b, c, d, e, f, g, h, i, j, k, l, m];
