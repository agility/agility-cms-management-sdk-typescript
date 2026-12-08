import { ConflictError, Exception, NewDataModelRequiredError } from "../models/exception";
import { Options } from "../models/options";
import {
    Audience, AudienceDeleted, AudienceRulesSchema, AudienceSaveRequest, Campaign, CampaignDeleted, CampaignSaveRequest, Engagement,
    Experience, ExperienceConflict, ExperienceConflictQuery, ExperienceConversionKeys, ExperienceDeleted,
    ExperienceListFilters, ExperiencePage, ExperienceResults, ExperienceResultsQuery, ExperienceSaveRequest,
    ExperienceUpdate, UpdateExperienceOptions, ExperiencesManifest, ExperiencesSummary, ResultsWindow, RunningTest, RunningTestsQuery, VisibilityAction
} from "../models/personalization";
import { buildQueryString } from "../util/queryString";
import { ClientInstance } from "./clientInstance";

/**
 * True for the 409 the API sends when a save's `expectedRevision` is stale: it carries `currentRevision` and says
 * "changed since you read it", so a taken name or a locked running test is not mistaken for it.
 */
function isRevisionConflict(err: unknown): boolean {
    if (!(err instanceof ConflictError)) return false;
    const data = err.responseData as { currentRevision?: unknown } | undefined;
    return typeof data?.currentRevision === "string" || /changed since you read it/i.test(err.apiMessage ?? "");
}

/** The most experiences one page of `listExperiences` returns. */
export const MAX_EXPERIENCES_PER_PAGE = 500;

/**
 * Personalization (PROD-3288): audiences, experiences (personalizations, A/B tests and visibility rules),
 * campaigns and results.
 *
 * For instances on the new data model with personalization turned on. The routes exist on API v2 only, so these
 * methods always send v2 (whatever `Options.apiVersion` says), and on a Classic instance they throw
 * `NewDataModelRequiredError` before sending anything (the data model is looked up once per instance, as for
 * `apiVersion: "auto"`; with `apiVersion: "v2"` there is no lookup). Where personalization is off for the
 * instance the API answers 403 (`PermissionDeniedError`); every write needs the Manage permission.
 *
 * ## The blocking rules
 *
 * These are enforced by the API and the same for every method that starts or resumes an experience.
 * - Two experiences can't run at once when they could change the same thing on the same page view. Running means
 *   active or paused; drafts and ended experiences hold nothing, and variants alone never block.
 * - The rules apply per placement. A page experience holds that whole page; an item experience with no page holds
 *   the item on every page it is on (and in lists); an item experience on a page holds it on that page only; a
 *   visibility experience holds its zone on its page. A page experience and an item experience touching that page
 *   block each other.
 * - Drafts can always be saved, even on a held target. Only `startExperience` (which also resumes a paused
 *   experience) is refused, with a 409 `ConflictError` whose message names the blocking experience.
 * - Items in a dynamic page's list can have variants and experiences; the item counts as on its dynamic page and
 *   its URL field stays on Control. Items inside a nested list can't have variants or experiences.
 *
 * `getExperienceConflicts` shows what holds a target before you try.
 */
export class PersonalizationMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * Throws `NewDataModelRequiredError` when the instance is on the Classic data model. Skipped with
     * `apiVersion: "v2"`. When the lookup itself fails the call goes on and the API answers (409 on Classic).
     */
    private async requireNewDataModel(guid: string): Promise<void> {
        if (this._options.apiVersion === "v2") return;
        const model = await this._clientInstance.knownDataModel(guid);
        if (model && model.dataModelVersion !== 2) {
            throw new NewDataModelRequiredError(
                `Personalization needs an instance on the new data model, and this instance is on the Classic data model.`);
        }
    }

    private async get<T>(guid: string, apiPath: string, what: string): Promise<T> {
        await this.requireNewDataModel(guid);
        try {
            const resp = await this._clientInstance.executeV2Get(apiPath, guid, this._options.token);
            return resp.data as T;
        } catch (err) {
            throw new Exception(what, err as Error);
        }
    }

    private async post<T>(guid: string, apiPath: string, body: any, what: string): Promise<T> {
        await this.requireNewDataModel(guid);
        try {
            const resp = await this._clientInstance.executeV2Post(apiPath, guid, this._options.token, body);
            return resp.data as T;
        } catch (err) {
            throw new Exception(what, err as Error);
        }
    }

    private async remove<T>(guid: string, apiPath: string, what: string): Promise<T> {
        await this.requireNewDataModel(guid);
        try {
            const resp = await this._clientInstance.executeV2Delete(apiPath, guid, this._options.token);
            return resp.data as T;
        } catch (err) {
            throw new Exception(what, err as Error);
        }
    }

    // --- Experiences ---

    /**
     * One page of the instance's experiences, filtered, searched and sorted by the database
     * (`GET experiences/paged`). Each carries its `target` (names of the item and page) unless `filters.include`
     * says otherwise. `typeCounts` counts the matches of each type, ignoring the `type` filter. See
     * `iterateExperiences` to walk every page.
     *
     * @param skip How many to skip. Default 0.
     * @param take How many to return, 1 to 500. Default 50.
     */
    async listExperiences(guid: string, filters: ExperienceListFilters = {}, skip: number = 0, take: number = 50): Promise<ExperiencePage> {
        const queryParams = buildQueryString({
            status: filters.status,
            type: filters.type,
            baselineContentID: filters.baselineContentID,
            pageID: filters.pageID,
            campaignID: filters.campaignID,
            withoutCampaign: filters.withoutCampaign ? true : undefined,
            search: filters.search,
            sort: filters.sort,
            direction: filters.direction,
            skip: Math.max(skip, 0),
            take: Math.min(Math.max(take, 1), MAX_EXPERIENCES_PER_PAGE),
            include: filters.include ?? "target",
            locale: filters.locale,
        });
        return await this.get<ExperiencePage>(guid, `experiences/paged${queryParams}`, `Unable to list the experiences.`);
    }

    /**
     * Every experience that matches `filters`, a page at a time (`pageSize`, default 100, at most 500), for
     * `for await`:
     *
     *     for await (const experience of client.personalizationMethods.iterateExperiences(guid, { status: "active" })) { ... }
     *
     * Stops after the last page.
     */
    async *iterateExperiences(guid: string, filters: ExperienceListFilters = {}, options: { pageSize?: number } = {}): AsyncGenerator<Experience> {
        const take = Math.min(Math.max(options.pageSize ?? 100, 1), MAX_EXPERIENCES_PER_PAGE);
        for (let skip = 0; ; skip += take) {
            const page = await this.listExperiences(guid, filters, skip, take);
            const items = page?.items ?? [];
            for (const item of items) yield item;
            const total = page?.totalCount ?? 0;
            if (items.length < take || skip + items.length >= total) return;
        }
    }

    /**
     * Every experience in priority order, with its variants and no paging (`GET experiences`). Prefer
     * `listExperiences` for a long list. `filters.search`, `sort`, `direction` and `withoutCampaign` don't apply here.
     */
    async getAllExperiences(guid: string, filters: Pick<ExperienceListFilters, "status" | "type" | "baselineContentID" | "pageID" | "campaignID" | "include" | "locale"> = {}): Promise<Experience[]> {
        const queryParams = buildQueryString({
            status: filters.status,
            type: filters.type,
            baselineContentID: filters.baselineContentID,
            pageID: filters.pageID,
            campaignID: filters.campaignID,
            include: filters.include,
            locale: filters.locale,
        });
        return await this.get<Experience[]>(guid, `experiences${queryParams}`, `Unable to get the experiences.`);
    }

    /**
     * One experience with its variants, and with `target` and `placements` (every page its component is placed on).
     * `locale` is the locale the names are read in, such as `en-us`.
     */
    async getExperience(guid: string, experienceID: number, locale?: string): Promise<Experience> {
        const queryParams = buildQueryString({ include: "placements", locale });
        return await this.get<Experience>(guid, `experiences/${experienceID}${queryParams}`, `Unable to get experience ${experienceID}.`);
    }

    /**
     * The running experiences (active or paused) that stop an experience from starting on a target: empty when the
     * target is free. Send `baselineContentID` for an item or component (with `pageID` when it is on a page), or
     * `pageID` alone for a page; `exceptExperienceID` leaves out the experience being edited, and `type` and
     * `zoneName` narrow it like the experience you mean to start. A 400 comes back with neither id, or an unknown type.
     *
     * The rules apply per placement; running means active or paused; variants never block; drafts can always be
     * saved and only start and resume are refused; items in a dynamic page's list can have variants and experiences
     * (their URL field stays on Control); items inside a nested list can't. See the class notes.
     */
    async getExperienceConflicts(guid: string, query: ExperienceConflictQuery): Promise<ExperienceConflict[]> {
        const queryParams = buildQueryString({
            baselineContentID: query.baselineContentID,
            pageID: query.pageID,
            exceptExperienceID: query.exceptExperienceID,
            locale: query.locale,
            type: query.type,
            zoneName: query.zoneName,
        });
        return await this.get<ExperienceConflict[]>(guid, `experiences/conflicts${queryParams}`, `Unable to get the experience conflicts.`);
    }

    /**
     * The running A/B tests (active or paused) an item or a page is involved in: an item is a test's baseline or a
     * component of a page a test targets, a page is a test's page (its page variants included). Empty when there are
     * none. Changing content under a running test is allowed: ask before publishing, because a publish is marked on
     * each of these tests' results (`ExperienceResults.changes`) and mixes the results from before and after.
     * Personalizations and visibility experiences are never listed. Send `contentID`, `pageID`, or both.
     */
    async getRunningTests(guid: string, query: RunningTestsQuery): Promise<RunningTest[]> {
        const queryParams = buildQueryString({ contentID: query.contentID, pageID: query.pageID });
        return await this.get<RunningTest[]>(guid, `experiences/running-tests${queryParams}`, `Unable to get the running A/B tests.`);
    }

    /**
     * Adds an experience (a draft) or changes one (`experienceID` set), and returns it as saved. Needs Manage.
     *
     * Drafts can always be saved, even when a running experience holds the target; only `startExperience` checks.
     * The save replaces the whole experience (a left-out `priority` becomes 0 and a left-out variant is removed),
     * so to change an existing one use `updateExperience`, which keeps the fields you don't name. `variants` and `rules`
     * are the whole list (at most 10), and variants are named by `variantKey` (they must exist on the item or page: save them with
     * `saveContentItem` or `savePage` first). Once started, `referenceKey`, `type` and `baselineContentID` can't
     * change. While an A/B test runs (active or paused) its setup is locked: a save that changes its variants (added,
     * removed or reordered), a weight (`controlWeight` or a variant's), `trafficPercent` or `conversionKey` is a 409
     * (`ConflictError`) "End this test and start a new one to change its variants, weights, traffic or goal."; a save
     * that sends the same values is fine, and the name, description, `endDate` and `priority` can change. A
     * personalization isn't locked this way. An ended experience can't change. 409 (`ConflictError`) when the name or
     * key is taken or the experience has ended.
     *
     * Two safeguards, both optional (a save without them works as it always has). On a change, `expectedRevision` (the
     * `revision` you read) makes the API refuse the save with a 409 (`ConflictError`) if the experience changed since.
     * On a create, `clientRequestID` makes a retry safe: after a lost response, send the same key again and you get the
     * experience the first request made, not a duplicate.
     */
    async saveExperience(guid: string, experience: ExperienceSaveRequest): Promise<Experience> {
        return await this.post<Experience>(guid, `experiences`, experience, `Unable to save the experience.`);
    }

    /**
     * Changes some fields of an experience and leaves the rest as they are, and returns it as saved. Needs Manage.
     * Use this instead of `saveExperience` to change one: `saveExperience` replaces the whole experience, so a
     * field you leave out is reset (a missing `priority` becomes 0, a missing variant is removed).
     *
     * It reads the experience with `getExperience`, lays `changes` over it into a full `ExperienceSaveRequest`, and
     * posts that with `saveExperience`. A field that is not in `changes` (or is `undefined`) keeps its current value.
     * `null` clears `description`, `startDate`, `endDate`, `campaignID`, `conversionKey`, `controlWeight`,
     * `baselineContentID`, `pageID` or `zoneName`. `variants` and `rules`, when you send them, replace the whole
     * list, so send every variant or rule you want to keep. A page experience (`target: "page"`) stays one.
     *
     * The same API limits apply as on `saveExperience`: once started, `referenceKey`, `type` and `baselineContentID`
     * can't change, an experiment's variants, weights and `controlWeight` are locked and its `trafficPercent` can
     * only go up; an ended experience can't change. `ConflictError` (409) and `BadRequestError` (400) come from the
     * save, `NotFoundError` (404) from the read when the experience doesn't exist.
     *
     * The read and the save are two requests, so the save carries the experience's `revision` from the read as
     * `expectedRevision`. If anyone changed the experience in between (another worker, an editor, a start or a pause),
     * nothing is written and the save throws `ConflictError` (409, message "This experience changed since you read it.
     * Read it again and reapply your change."; `err.responseData.currentRevision` is the current revision), so two
     * workers can't overwrite each other. The check is made by the API inside the save's transaction. Against a
     * Management API that sends no `revision` the save is unchecked, as it used to be. To check against a revision you
     * read earlier, put `expectedRevision` in `changes`.
     *
     * `options.retryOnConflict` (default `false`): on that revision conflict, read again, lay `changes` over the new
     * state and save once more, at most one retry (any other 409, such as a taken name, is thrown as it is). It is off by
     * default on purpose: a retry applies a change you decided against the old state on top of someone else's edit,
     * which is fine for a change that doesn't depend on what it replaces (a description, a priority, raising traffic) and
     * wrong for one that does (a variant list built from the old one, "pause it" after someone ended it). Turn it on
     * when you know the change stands alone; otherwise catch the `ConflictError`, read the experience and decide.
     *
     * @param changes The fields to change. `experienceID` isn't part of it: the experience is the one in `experienceID`.
     * @param options `retryOnConflict`: retry once after a revision conflict. Default `false`.
     */
    async updateExperience(guid: string, experienceID: number, changes: ExperienceUpdate, options: UpdateExperienceOptions = {}): Promise<Experience> {
        try {
            return await this.readMergeSave(guid, experienceID, changes);
        } catch (err) {
            if (!options.retryOnConflict || !isRevisionConflict(err)) throw err;
            // changes.expectedRevision (a revision the caller read earlier) is stale by definition now: the retry uses the fresh read's
            const { expectedRevision: _stale, ...rest } = changes ?? {};
            return await this.readMergeSave(guid, experienceID, rest);
        }
    }

    private async readMergeSave(guid: string, experienceID: number, changes: ExperienceUpdate): Promise<Experience> {
        const current = await this.getExperience(guid, experienceID);
        const merged: ExperienceSaveRequest = {
            experienceID: current.experienceID,
            name: current.name,
            referenceKey: current.referenceKey,
            description: current.description ?? null,
            type: current.type as ExperienceSaveRequest["type"],
            target: (current.targetType ?? undefined) as ExperienceSaveRequest["target"],
            priority: current.priority,
            startDate: current.startDate ?? null,
            endDate: current.endDate ?? null,
            trafficPercent: current.trafficPercent,
            controlWeight: current.controlWeight ?? null,
            baselineContentID: current.baselineContentID ?? null,
            pageID: current.pageID ?? null,
            zoneName: current.zoneName ?? null,
            campaignID: current.campaignID ?? null,
            conversionKey: current.conversionKey ?? null,
            // the revision of what was just read: a write since then makes the API refuse this save (409)
            ...(current.revision ? { expectedRevision: current.revision } : {}),
            variants: (current.variants ?? []).map(v => ({ variantKey: v.variantKey, name: v.name ?? null, audienceID: v.audienceID ?? null, weight: v.weight ?? null })),
            rules: (current.rules ?? []).map(r => ({ audienceID: r.audienceID, action: (r.action ?? "show") as VisibilityAction })),
        };
        for (const [key, value] of Object.entries(changes ?? {})) {
            if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
        }
        merged.experienceID = current.experienceID;
        return await this.saveExperience(guid, merged);
    }

    /**
     * Starts a draft experience or resumes a paused one, and returns it, now active. Needs Manage.
     *
     * Throws `ConflictError` (409) with the API's message naming what stops it: a running experience that holds the
     * target (see `getExperienceConflicts`), no variants, a variant not published in `locale`, a missing audience,
     * weights that don't add up to 100, an `endDate` that has passed, or the experience already being active or ended.
     *
     * The rule is one running experience per Component, item or page, where running means active OR paused (and the
     * per-placement rules above). Pausing the blocker does not free the target; only ending it does. When the start is
     * refused for that reason, the draft is still saved: it can be started once the blocking experience ends. Report the
     * blocker (the message names it) and leave it alone rather than ending it to make room.
     *
     * @param locale The locale its variants are checked in, such as `en-us`. An experience isn't tied to a locale: in
     * any other locale the manifest carries the variants published there.
     */
    async startExperience(guid: string, experienceID: number, locale?: string): Promise<Experience> {
        const queryParams = buildQueryString({ locale });
        return await this.post<Experience>(guid, `experiences/${experienceID}/start${queryParams}`, undefined, `Unable to start experience ${experienceID}.`);
    }

    /**
     * Pauses an active experience: visitors see the baseline until it is started again. A paused experience still
     * holds its target. Needs Manage. `ConflictError` (409) when it isn't active.
     */
    async pauseExperience(guid: string, experienceID: number): Promise<Experience> {
        return await this.post<Experience>(guid, `experiences/${experienceID}/pause`, undefined, `Unable to pause experience ${experienceID}.`);
    }

    /**
     * Ends an active or paused experience for good; it can't be started again, and it frees its target. The
     * variants stay published. Needs Manage. `ConflictError` (409) for a draft (delete it) or an ended one.
     */
    async endExperience(guid: string, experienceID: number): Promise<Experience> {
        return await this.post<Experience>(guid, `experiences/${experienceID}/end`, undefined, `Unable to end experience ${experienceID}.`);
    }

    /**
     * Ends an experiment in favour of one arm and records the winner (`winnerVariantKey`, `promotedDate`). Needs
     * Manage. It changes no content: to make the winner the baseline, copy its fields onto the item or page with
     * `saveContentItem` or `savePage` (a save, so a version, the workflow and maybe an approval) and publish.
     *
     * @param winnerVariantKey The winning variant's key, or `"control"` when the item or page itself won.
     * `BadRequestError` when it isn't an experiment or the key isn't one of its arms; `ConflictError` for a draft or an ended one.
     */
    async promoteExperience(guid: string, experienceID: number, winnerVariantKey: string): Promise<Experience> {
        if (!winnerVariantKey) {
            throw new Exception(`promoteExperience needs winnerVariantKey: a variant key, or "control".`);
        }
        return await this.post<Experience>(guid, `experiences/${experienceID}/promote`, { variantKey: winnerVariantKey }, `Unable to promote experience ${experienceID}.`);
    }

    /**
     * Deletes an experience. Needs Manage. `ConflictError` (409) while it is active: pause or end it first. Its
     * variants stay on the item or page.
     */
    async deleteExperience(guid: string, experienceID: number): Promise<ExperienceDeleted> {
        return await this.remove<ExperienceDeleted>(guid, `experiences/${experienceID}`, `Unable to delete experience ${experienceID}.`);
    }

    // --- Results (Agility's own analytics) ---

    /**
     * One experience's results per arm (the control and each variant): visitors, exposures, conversions and, for an
     * experiment, a status and a winner when it has one. The window is `from` (default: when it was first started)
     * to `to` (default: when it ended, or now); `conversionKey` counts one goal. A visibility experience has no
     * results (400).
     */
    async getExperienceResults(guid: string, experienceID: number, query: ExperienceResultsQuery = {}): Promise<ExperienceResults> {
        const queryParams = buildQueryString({ from: query.from, to: query.to, conversionKey: query.conversionKey });
        return await this.get<ExperienceResults>(guid, `analytics/experiences/${experienceID}/results${queryParams}`, `Unable to get the results of experience ${experienceID}.`);
    }

    /** The goals (conversion keys) sent for one experience, most events first, for choosing a results `conversionKey`. */
    async getExperienceConversionKeys(guid: string, experienceID: number, window: ResultsWindow = {}): Promise<ExperienceConversionKeys> {
        const queryParams = buildQueryString({ from: window.from, to: window.to });
        return await this.get<ExperienceConversionKeys>(guid, `analytics/experiences/${experienceID}/results/conversion-keys${queryParams}`, `Unable to get the conversion keys of experience ${experienceID}.`);
    }

    /** Every experience with activity in the window (default: the last 30 days): exposures, conversions and approximate visitors. */
    async getExperiencesSummary(guid: string, window: ResultsWindow = {}): Promise<ExperiencesSummary> {
        const queryParams = buildQueryString({ from: window.from, to: window.to });
        return await this.get<ExperiencesSummary>(guid, `analytics/experiences/summary${queryParams}`, `Unable to get the experiences summary.`);
    }

    /** One page's visitor events by day: page views, component views, clicks, visible time, exposures, conversions, visitors. Default window: the last 30 days. */
    async getPageEngagement(guid: string, pageID: number, window: ResultsWindow = {}): Promise<Engagement> {
        const queryParams = buildQueryString({ from: window.from, to: window.to });
        return await this.get<Engagement>(guid, `analytics/engagement/page/${pageID}${queryParams}`, `Unable to get the engagement of page ${pageID}.`);
    }

    /** One content item's visitor events by day, as rendered (a variant's views are the variant's). Default window: the last 30 days. */
    async getItemEngagement(guid: string, contentID: number, window: ResultsWindow = {}): Promise<Engagement> {
        const queryParams = buildQueryString({ from: window.from, to: window.to });
        return await this.get<Engagement>(guid, `analytics/engagement/item/${contentID}${queryParams}`, `Unable to get the engagement of item ${contentID}.`);
    }

    // --- Manifest ---

    /**
     * The experiences manifest for a locale: what a site reads to decide which variant a visitor sees. `fetch` mode
     * (the default) holds the active experiences and their published variants; `preview` adds draft and paused
     * experiences and unpublished variants. Where personalization is off for the instance it is an empty manifest,
     * not a 403.
     */
    async getExperiencesManifest(guid: string, locale: string, mode: "fetch" | "preview" = "fetch"): Promise<ExperiencesManifest> {
        const queryParams = buildQueryString({ mode: mode === "fetch" ? undefined : mode });
        return await this.get<ExperiencesManifest>(guid, `${encodeURIComponent(locale)}/experiences/manifest${queryParams}`, `Unable to get the experiences manifest.`);
    }

    // --- Audiences ---

    /** The instance's audiences, by name. `usedByExperiences` counts the experiences that use one and have not ended. */
    async listAudiences(guid: string): Promise<Audience[]> {
        return await this.get<Audience[]>(guid, `audiences`, `Unable to list the audiences.`);
    }

    /**
     * The JSON Schema (draft-07) for an audience's `rules`, generated by the API from the same grammar the save is
     * checked against. Read-only. Use it to build rules, or to check a rule set before saving.
     */
    async getAudienceRulesSchema(guid: string): Promise<AudienceRulesSchema> {
        return await this.get<AudienceRulesSchema>(guid, `audiences/schema`, `Unable to get the audience rules schema.`);
    }

    /** One audience, with its rules. */
    async getAudience(guid: string, audienceID: number): Promise<Audience> {
        return await this.get<Audience>(guid, `audiences/${audienceID}`, `Unable to get audience ${audienceID}.`);
    }

    /**
     * Adds an audience, or changes one (`audienceID` set), and returns it as saved. Needs Manage. `ConflictError`
     * (409) when the name or `referenceKey` is taken; `BadRequestError` (400) lists each mistake in `rules` with its
     * path. Changing an audience that running experiences use changes who sees their variants.
     */
    async saveAudience(guid: string, audience: AudienceSaveRequest): Promise<Audience> {
        return await this.post<Audience>(guid, `audiences`, audience, `Unable to save the audience.`);
    }

    /** Deletes an audience. Needs Manage. `ConflictError` (409) while an experience that hasn't ended uses it; the message names them. */
    async deleteAudience(guid: string, audienceID: number): Promise<AudienceDeleted> {
        return await this.remove<AudienceDeleted>(guid, `audiences/${audienceID}`, `Unable to delete audience ${audienceID}.`);
    }

    // --- Campaigns ---

    /** The instance's campaigns, by name, each with how many of its experiences are in each status. */
    async listCampaigns(guid: string): Promise<Campaign[]> {
        return await this.get<Campaign[]>(guid, `campaigns`, `Unable to list the campaigns.`);
    }

    /** One campaign, with how many of its experiences are in each status. */
    async getCampaign(guid: string, campaignID: number): Promise<Campaign> {
        return await this.get<Campaign>(guid, `campaigns/${campaignID}`, `Unable to get campaign ${campaignID}.`);
    }

    /**
     * Adds a campaign, or changes one (`campaignID` set), and returns it as saved. Needs Manage. `ConflictError`
     * (409) when the name or `referenceKey` is taken. Put an experience in a campaign with `campaignID` on `saveExperience`.
     */
    async saveCampaign(guid: string, campaign: CampaignSaveRequest): Promise<Campaign> {
        return await this.post<Campaign>(guid, `campaigns`, campaign, `Unable to save the campaign.`);
    }

    /** Deletes a campaign. Needs Manage. Its experiences are taken out of it (`detachedExperiences`), not deleted, paused or ended. */
    async deleteCampaign(guid: string, campaignID: number): Promise<CampaignDeleted> {
        return await this.remove<CampaignDeleted>(guid, `campaigns/${campaignID}`, `Unable to delete campaign ${campaignID}.`);
    }
}
