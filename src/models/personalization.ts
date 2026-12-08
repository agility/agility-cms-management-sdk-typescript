/**
 * Personalization (PROD-3288): audiences, experiences, campaigns and results. Instances on the new data model with
 * personalization turned on. See `PersonalizationMethods`.
 */

/** `personalization` shows a variant by audience, `experiment` (an A/B test) by weight, `visibility` shows or hides a component on a page. */
export type ExperienceType = "personalization" | "experiment" | "visibility";

/** `draft` until started; `active` and `paused` are running; `ended` is final. */
export type ExperienceStatus = "draft" | "active" | "paused" | "ended";

/** `page` when the experience is on a page's own variants; left out (`null`) for an item or component. */
export type ExperienceTarget = "item" | "page";

/** What a visibility rule does for the audience it names. */
export type VisibilityAction = "show" | "hide";

/** How an experience list is ordered. */
export type ExperienceSort = "name" | "type" | "status" | "campaign";

/** Why a running experience blocks a target. */
export type ExperienceConflictReason = "sameComponent" | "samePage" | "componentOnPage" | "pageOfComponent";

/** One arm of an experience, as stored. An item's or a page's variants are named by `variantKey`. */
export interface ExperienceVariant {
    experienceVariantID?: number;
    /** Not used for item and page variants, which are named by key. */
    contentID?: number | null;
    variantKey: string;
    name?: string | null;
    /** Personalization: the audience that sees this variant. */
    audienceID?: number | null;
    /** Experiment: the percent of the experiment's visitors that see it. */
    weight?: number | null;
    sortOrder?: number;
}

/** One rule of a visibility experience. */
export interface ExperienceRule {
    experienceRuleID?: number;
    audienceID: number;
    action?: VisibilityAction | string | null;
    sortOrder?: number;
}

/** The read-only target of an experience, with names, from `include=target` or `include=placements`. */
export interface ExperienceTargetInfo {
    contentID?: number | null;
    contentTitle?: string | null;
    contentDefinitionName?: string | null;
    pageID?: number | null;
    pageName?: string | null;
    pagePath?: string | null;
    zoneName?: string | null;
    targetType?: string | null;
    pageVariantKeys?: string[] | null;
}

/** A page a component of an experience is placed on (`include=placements`). */
export interface ExperiencePlacement {
    pageID: number;
    pageName?: string | null;
    pagePath?: string | null;
    zoneName?: string | null;
}

/** One experience: a personalization, an A/B test (`experiment`) or a visibility rule. */
export interface Experience {
    experienceID: number;
    name: string;
    referenceKey: string;
    description?: string | null;
    type: ExperienceType | string;
    /** `"page"` for an experience on a page's variants; `null` otherwise. */
    targetType?: string | null;
    status: ExperienceStatus | string;
    /** Lower is tried first. */
    priority: number;
    startDate?: string | null;
    endDate?: string | null;
    /** The share of visitors that take part, above 0 and up to 100. */
    trafficPercent: number;
    /** Experiment: the percent that stays on the baseline (control). */
    controlWeight?: number | null;
    /** The item or component the experience is on. `null` for a page experience. */
    baselineContentID?: number | null;
    pageID?: number | null;
    zoneName?: string | null;
    /** Visibility: what a visitor no rule matches gets. Worked out by the API. */
    defaultAction?: string | null;
    winnerVariantKey?: string | null;
    promotedDate?: string | null;
    startedDate?: string | null;
    endedDate?: string | null;
    variants: ExperienceVariant[];
    rules: ExperienceRule[];
    campaignID?: number | null;
    /** The goal results count conversions of. */
    conversionKey?: string | null;
    /**
     * A token that changes on every write to the experience (a save, a start, a pause, an end, a promote). Send it back
     * as `expectedRevision` on a save and the API refuses the save (409, `ConflictError`) if the experience changed since
     * you read it. `null` from a Management API whose instance can't store one yet. `updateExperience` sends it for you.
     */
    revision?: string | null;
    createdDate?: string;
    createdAuthorID?: number;
    lastModifiedDate?: string;
    lastModifiedAuthorID?: number;
    /** With `include=target` (the list) or `include=placements` (one experience). */
    target?: ExperienceTargetInfo | null;
    /** With `include=target`. */
    campaign?: { campaignID: number; name: string } | null;
    /** With `include=placements`, for an experience on a component: every page it is placed on. */
    placements?: ExperiencePlacement[] | null;
}

/** A variant in an experience save. Name an item's or page's variant by `variantKey`; never send a `contentID`. */
export interface ExperienceVariantSave {
    variantKey: string;
    name?: string | null;
    /** Personalization: the audience (an audience is used once). */
    audienceID?: number | null;
    /** Experiment: percent; `controlWeight` plus the weights add up to 100. */
    weight?: number | null;
}

/** A rule in a visibility experience's save. */
export interface ExperienceRuleSave {
    audienceID: number;
    action: VisibilityAction;
}

/**
 * The body of `saveExperience`. The API's save replaces the whole experience: a left-out `priority` becomes 0 and
 * a left-out variant is removed. To change one, use `updateExperience`, which reads it and sends every field.
 */
export interface ExperienceSaveRequest {
    /** Set to change an experience; leave out (or below 1) to add one, which starts as a draft. */
    experienceID?: number;
    name?: string;
    /** Left out on a new experience, one is made from the name. Can't change once started. */
    referenceKey?: string;
    description?: string | null;
    /** Required when adding. Can't change once started. */
    type?: ExperienceType;
    /** `"page"` for an experience on a page's own variants (send `pageID`, no `baselineContentID`). */
    target?: ExperienceTarget;
    priority?: number;
    startDate?: string | null;
    endDate?: string | null;
    /** Default 100. An experiment's can only go up once started. */
    trafficPercent?: number;
    /** Experiment: the percent that stays on the baseline. */
    controlWeight?: number | null;
    /** The item or component. Can't change once started. */
    baselineContentID?: number | null;
    /** Run on this page only (an item), or the page itself (a page experience), or a visibility experience's page. */
    pageID?: number | null;
    /** Visibility: the zone. */
    zoneName?: string | null;
    campaignID?: number | null;
    /** The goal results count conversions of. */
    conversionKey?: string | null;
    /**
     * Only on a change (`experienceID` set): the `revision` you read. If the experience was written since (by anyone),
     * nothing is saved and the API answers 409 (`ConflictError`; `err.responseData.currentRevision` is the current one):
     * read it again and reapply your change. Checked inside the save's transaction, so it holds for two saves at once.
     * Leave it out and the save works as it always has. `updateExperience` sets it from the experience it reads.
     */
    expectedRevision?: string | null;
    /**
     * Only on a create (no `experienceID`): a key you make up (1 to 64 letters, digits, `_ - . :`) and send again if the
     * response is lost. The same key on the same instance returns the experience the first request created, with the
     * same `experienceID`, instead of a second one; a different key makes another. Ignored on a change.
     */
    clientRequestID?: string | null;
    /** The whole list, in the order a personalization tries them; at most 10. */
    variants?: ExperienceVariantSave[];
    /** Visibility: the whole list, in the order to try them; at most 10. */
    rules?: ExperienceRuleSave[];
}

/**
 * What `updateExperience` changes: any field of `ExperienceSaveRequest` except `experienceID`. A field you leave out
 * (or set to `undefined`) keeps its current value. `null` clears a field that allows it (`description`, `startDate`,
 * `endDate`, `campaignID`, `conversionKey`, `controlWeight`, `baselineContentID`, `pageID`, `zoneName`). `variants`
 * and `rules`, when sent, replace the whole list.
 */
export type ExperienceUpdate = Partial<Omit<ExperienceSaveRequest, "experienceID">>;

/** Options of `updateExperience`. */
export interface UpdateExperienceOptions {
    /**
     * On a revision conflict (the experience changed between the read and the save), read again and save once more. At most
     * one retry. Default `false`: a retry puts a change decided against the old state on top of someone else's edit, so
     * turn it on only for a change that stands alone (a description, a priority, a traffic raise).
     */
    retryOnConflict?: boolean;
}

/** A running (active or paused) experience that blocks a target. */
export interface ExperienceConflict {
    experienceID: number;
    name: string;
    type: ExperienceType | string;
    status: ExperienceStatus | string;
    reason: ExperienceConflictReason | string;
    contentID?: number | null;
    contentTitle?: string | null;
    pageID?: number | null;
    pageName?: string | null;
}

/**
 * A running A/B test (active or paused) that an item or a page is involved in. `getRunningTests` returns them.
 * `reason`: `item` (the item is the test's baseline content), `componentOfPage` (the item is a component on a
 * page the test targets) or `page` (the page is the test's page).
 */
export interface RunningTest {
    experienceID: number;
    name: string;
    status: string;
    reason: string;
    /** The test's baseline item (reason `item`). */
    contentID?: number | null;
    /** The test's page (reason `page`), or the page the item is a component of (reason `componentOfPage`). */
    pageID?: number | null;
}

/** What `getRunningTests` asks about: an item, a page, or both (the tests are joined). */
export interface RunningTestsQuery {
    contentID?: number;
    pageID?: number;
}

/**
 * A marker on a running A/B test's results, in `ExperienceResults.changes`. "Content changed": an item or a page
 * involved in the test was published while it ran, so the visitors before and after saw different content.
 * "Traffic raised": the test's traffic share was raised while it ran (it can go up, not down).
 */
export interface ExperienceChange {
    /** When it was published (UTC, ISO 8601). */
    at: string;
    /** The item published, or null when a page was. */
    contentID?: number | null;
    /** The page published, or null when an item was. */
    pageID?: number | null;
    /** The version the publish made. */
    versionID?: number | null;
    languageCode?: string | null;
    /** The user who published, or who raised the traffic. */
    authorID?: number | null;
    /** `content` (a publish) or `traffic` (a raise). Left out by older servers: read it as `content`. */
    kind?: 'content' | 'traffic';
    /** Traffic marker: the traffic share before the raise, in percent. */
    trafficFrom?: number | null;
    /** Traffic marker: the traffic share after the raise, in percent. */
    trafficTo?: number | null;
}

/** What `getExperienceConflicts` asks about. Send `baselineContentID` (with `pageID` when it is on a page), or `pageID` alone for a page. */
export interface ExperienceConflictQuery {
    baselineContentID?: number;
    pageID?: number;
    /** Leave this experience out (the one being edited). */
    exceptExperienceID?: number;
    locale?: string;
    /** Narrows the question like the experience you mean to start. Without it, a `zoneName` means visibility. */
    type?: ExperienceType;
    /** Visibility: the zone. */
    zoneName?: string;
}

/** The filters of `listExperiences` and `iterateExperiences`. All are optional and they combine. */
export interface ExperienceListFilters {
    status?: ExperienceStatus;
    type?: ExperienceType;
    /** Only the experiences on this content item. */
    baselineContentID?: number;
    /** Only the experiences made on this page. */
    pageID?: number;
    campaignID?: number;
    /** Only the experiences in no campaign. */
    withoutCampaign?: boolean;
    /** Part of the name. */
    search?: string;
    sort?: ExperienceSort;
    direction?: "asc" | "desc";
    /** `target`, `campaign`, or both; the SDK sends `target` unless you say otherwise. */
    include?: string;
    /** The locale the target's names are read in, such as `en-us`. */
    locale?: string;
}

/** One page of experiences. */
export interface ExperiencePage {
    items: Experience[];
    totalCount: number;
    skip: number;
    take: number;
    /** How many experiences of each type match the filters other than `type`, for tabs. */
    typeCounts?: { [type: string]: number };
}

export interface ExperienceDeleted {
    experienceID: number;
    deleted: boolean;
}

/** One audience: a named rule set. */
export interface Audience {
    audienceID: number;
    name: string;
    referenceKey: string;
    description?: string | null;
    /** The rule set, in grammar version 1. See `AudienceRules`. */
    rules: AudienceRules;
    /** True when a rule reads something kept in a cookie, so it can't match before consent. */
    requiresConsent?: boolean;
    /** The experiences that use it and have not ended. */
    usedByExperiences?: number;
    createdDate?: string;
    createdAuthorID?: number;
    lastModifiedDate?: string;
    lastModifiedAuthorID?: number;
}

export type AudienceRuleType = "country" | "region" | "city" | "language" | "device" | "query" | "campaign" | "referrer" | "landingPage" | "visitor" | "dateTime" | "trait";

export type AudienceRuleOp = "eq" | "neq" | "in" | "notIn" | "contains" | "startsWith" | "endsWith" | "exists" | "notExists" | "gt" | "gte" | "lt" | "lte" | "before" | "after";

type RuleScalar = string | number | boolean;
type NonEmpty<T> = [T, ...T[]];
/** The keys of a `campaign` condition: the UTM field it reads. */
export type AudienceCampaignKey = "utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content";

type NoKey = { key?: undefined };
type KeyOf<K extends string> = { key: K };
// One shape per operator class. A condition has `value` or `values` or neither, never both:
type Equals<T extends AudienceRuleType, V, K> = { type: T; op: "eq" | "neq"; value: V; values?: undefined } & K;
type OneOf<T extends AudienceRuleType, V, K> = { type: T; op: "in" | "notIn"; values: NonEmpty<V>; value?: undefined } & K;
type Text<T extends AudienceRuleType, K, O extends string = "contains" | "startsWith" | "endsWith"> = { type: T; op: O; value: string; values?: undefined } & K;
type Presence<T extends AudienceRuleType, K> = { type: T; op: "exists" | "notExists"; value?: undefined; values?: undefined } & K;
type Compare<T extends AudienceRuleType, K> = { type: T; op: "gt" | "gte" | "lt" | "lte"; value: number; values?: undefined } & K;

/**
 * One condition of an audience's rules. A union with one member per condition type and operator class, so the
 * type decides the operators, whether `key` is needed and what the value can be (the same grammar the API checks
 * and `GET audiences/schema` describes):
 *
 * - `country` (two-letter code), `region`, `city`: `eq` `neq` `in` `notIn`. `language`: those and `startsWith`.
 * - `device`: `eq` `neq` `in` `notIn` with `mobile`, `tablet` or `desktop`.
 * - `query` (`key` is the parameter), `campaign` (`key` is a `utm_*` field; needs consent), `referrer`: equality, `in`,
 *   `contains` `startsWith` `endsWith`, `exists` `notExists`. `landingPage` (needs consent): the same without presence.
 * - `visitor` (needs consent): `eq` with `new` or `returning`.
 * - `dateTime`: `before` or `after` an ISO 8601 date and time with an offset or Z.
 * - `trait` (`key` is the trait name): equality and `in` on a string, number or boolean, text and presence operators,
 *   and `gt` `gte` `lt` `lte` on a number.
 */
export type AudienceCondition =
    | Equals<"country", string, NoKey> | OneOf<"country", string, NoKey>
    | Equals<"region", string, NoKey> | OneOf<"region", string, NoKey>
    | Equals<"city", string, NoKey> | OneOf<"city", string, NoKey>
    | Equals<"language", string, NoKey> | OneOf<"language", string, NoKey> | Text<"language", NoKey, "startsWith">
    | Equals<"device", "mobile" | "tablet" | "desktop", NoKey> | OneOf<"device", "mobile" | "tablet" | "desktop", NoKey>
    | Equals<"query", string, KeyOf<string>> | OneOf<"query", string, KeyOf<string>> | Text<"query", KeyOf<string>> | Presence<"query", KeyOf<string>>
    | Equals<"campaign", string, KeyOf<AudienceCampaignKey>> | OneOf<"campaign", string, KeyOf<AudienceCampaignKey>> | Text<"campaign", KeyOf<AudienceCampaignKey>> | Presence<"campaign", KeyOf<AudienceCampaignKey>>
    | Equals<"referrer", string, NoKey> | OneOf<"referrer", string, NoKey> | Text<"referrer", NoKey> | Presence<"referrer", NoKey>
    | Equals<"landingPage", string, NoKey> | OneOf<"landingPage", string, NoKey> | Text<"landingPage", NoKey>
    | { type: "visitor"; op: "eq"; value: "new" | "returning"; values?: undefined; key?: undefined }
    | { type: "dateTime"; op: "before" | "after"; value: string; values?: undefined; key?: undefined }
    | Equals<"trait", RuleScalar, KeyOf<string>> | OneOf<"trait", RuleScalar, KeyOf<string>> | Text<"trait", KeyOf<string>> | Presence<"trait", KeyOf<string>> | Compare<"trait", KeyOf<string>>;

/** The innermost group (level 3): conditions only. */
export interface AudienceLeafGroup {
    match: "all" | "any";
    rules: NonEmpty<AudienceCondition>;
}

/** A group inside the rule set (level 2): conditions and groups of conditions. */
export interface AudienceGroup {
    match: "all" | "any";
    rules: NonEmpty<AudienceCondition | AudienceLeafGroup>;
}

/**
 * An audience's rules, grammar version 1. The rule set is level 1 and groups nest to 3 levels; a group holds at
 * least one rule; a rule set holds at most 50 conditions:
 * `{ version: 1, match: "all", rules: [{ type: "visitor", op: "eq", value: "returning" }] }`.
 * A save with a mistake is refused with a 400 that lists each one with its JSON path and what is allowed there.
 * `getAudienceRulesSchema` returns the same grammar as JSON Schema.
 */
export interface AudienceRules {
    version: 1;
    match: "all" | "any";
    rules: NonEmpty<AudienceCondition | AudienceGroup>;
}

/** The JSON Schema (draft-07) for an audience's `rules`, generated by the API from the grammar it validates against. */
export interface AudienceRulesSchema {
    $schema: string;
    title: string;
    description: string;
    type: "object";
    required: string[];
    properties: { [name: string]: unknown };
    definitions: { [name: string]: unknown };
    /** Each condition type with its operators, whether it takes a key, and whether it needs the visitor's consent. */
    "x-conditionTypes": { [type: string]: { operators: AudienceRuleOp[]; key: string; requiresConsent: boolean } };
    "x-grammarVersion": number;
    "x-maxConditions": number;
    "x-maxDepth": number;
    [name: string]: unknown;
}

/** The body of `saveAudience`. */
export interface AudienceSaveRequest {
    /** Set to change an audience; leave out (or below 1) to add one. */
    audienceID?: number;
    name?: string;
    /** Left out, a new audience gets one made from its name and a change keeps its own. */
    referenceKey?: string;
    description?: string | null;
    rules?: AudienceRules;
}

export interface AudienceDeleted {
    audienceID: number;
    deleted: boolean;
}

/** One campaign: a group of experiences. */
export interface Campaign {
    campaignID: number;
    name: string;
    referenceKey: string;
    description?: string | null;
    /** How many of its experiences are in each status, counted when read. */
    experiences?: { draft: number; active: number; paused: number; ended: number; total: number };
    createdDate?: string;
    createdAuthorID?: number;
    lastModifiedDate?: string;
    lastModifiedAuthorID?: number;
}

/** The body of `saveCampaign`. Put an experience in a campaign with `campaignID` on `saveExperience`. */
export interface CampaignSaveRequest {
    /** Set to change a campaign; leave out (or below 1) to add one. */
    campaignID?: number;
    name?: string;
    referenceKey?: string;
    description?: string | null;
}

export interface CampaignDeleted {
    campaignID: number;
    deleted: boolean;
    /** How many experiences were taken out of the campaign. They are not deleted, paused or ended. */
    detachedExperiences: number;
    message: string;
}

/** The window of a results or engagement read: days as `YYYY-MM-DD`. */
export interface ResultsWindow {
    /** The first day. */
    from?: string;
    /** The last day, included. */
    to?: string;
}

export interface ExperienceResultsQuery extends ResultsWindow {
    /** Count only this goal. Left out, any goal. */
    conversionKey?: string;
}

/** One arm (the control or a variant) of an experiment's or personalization's results. */
export interface ExperienceArmResult {
    variantKey: string;
    name?: string | null;
    visitors: number;
    visits: number;
    exposures: number;
    conversions: number;
    rate?: number | null;
    probabilityToBeBest?: number | null;
    expectedShare?: number | null;
    observedShare?: number | null;
}

/**
 * One experience's results. An experiment gets a `status` (`winner`, `too-early`, `too-small`, `srm`,
 * `no-clear-winner`, `no-data`) and a `winner` when it has one; a personalization has no winner. A visibility
 * experience has no results (400).
 */
export interface ExperienceResults {
    experienceID: number;
    experienceType: string;
    from: string;
    to: string;
    conversionKey: string;
    status: string;
    winner?: string | null;
    /** Sample ratio mismatch: the split of visitors doesn't match the plan. */
    srm: boolean;
    fullDays: number;
    excludedMultiArmVisitors: number;
    arms: ExperienceArmResult[];
    readAt: string;
    /**
     * Times an item or page involved in this A/B test was published while it ran, inside the window, oldest first.
     * Empty when there were none (and always for a personalization). The results from before and after mix.
     */
    changes: ExperienceChange[];
}

export interface ExperienceConversionKey {
    conversionKey: string;
    events: number;
    visits: number;
    visitors: number;
    firstSeen?: string | null;
    lastSeen?: string | null;
}

/** The goals (conversion keys) sent for one experience, most events first. */
export interface ExperienceConversionKeys {
    experienceID: number;
    from: string;
    to: string;
    keys: ExperienceConversionKey[];
    readAt: string;
}

export interface ExperienceSummaryRow {
    experienceID: number;
    name?: string | null;
    type?: string | null;
    status?: string | null;
    arms: string[];
    exposures: number;
    conversions: number;
    visitors: number;
    firstDay?: string | null;
    lastDay?: string | null;
}

/** Every experience with activity in a window. */
export interface ExperiencesSummary {
    window: { from?: string; to?: string; [key: string]: any };
    experiences: ExperienceSummaryRow[];
    readAt: string;
}

export interface EngagementDay {
    date?: string | null;
    pageViews?: number | null;
    componentViews: number;
    clicks: number;
    engagementEvents?: number | null;
    visibleMs: number;
    exposures: number;
    conversions?: number | null;
    visitors?: number | null;
}

/** One page's or item's visitor events by day. */
export interface Engagement {
    type: string;
    id: number;
    window: { from?: string; to?: string; [key: string]: any };
    totals: EngagementDay;
    daily: EngagementDay[];
    readAt: string;
}

/**
 * The experiences manifest for one locale: what a site needs to decide which variant a visitor sees. A published
 * contract (schema version 1); properties the SDK doesn't list are passed through.
 */
export interface ExperiencesManifest {
    schemaVersion: number;
    /** A hash of the content, also the ETag. */
    version: string;
    locale: string;
    mode: "fetch" | "preview" | string;
    audiences: { id: number; key: string; name?: string | null; requiresConsent: boolean; rules: AudienceRules }[];
    experiences: { id: number; key: string; name?: string | null; type: string; status: string; [key: string]: any }[];
    index: { [key: string]: any };
    [key: string]: any;
}
