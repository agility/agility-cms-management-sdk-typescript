import { Exception, NewDataModelRequiredError } from "../models/exception";
import { Options } from "../models/options";
import {
    ContentUsageResponse, TopContentResponse, UsageObjectQuery, UsageSummaryResponse, UsageTopQuery, UsageWindowQuery
} from "../models/analytics";
import { buildQueryString } from "../util/queryString";
import { ClientInstance } from "./clientInstance";

/** The most rows `getUsageTop` returns (the API answers 400 above it, so the SDK keeps `take` within 1 to 100). */
export const MAX_USAGE_TOP_ROWS = 100;

/**
 * Content usage (PROD-3288): how often the instance's content is requested through the CDN, from the CDN's
 * request logs added up by day (UTC).
 *
 * For instances on the new data model. The routes (`analytics/usage/...`) exist on API v2 only, so these methods
 * always send v2 (whatever `Options.apiVersion` says), and on a Classic instance they throw
 * `NewDataModelRequiredError` before sending anything (the data model is looked up once per instance, as for
 * `apiVersion: "auto"`; with `apiVersion: "v2"` there is no lookup). If the API is called anyway for a Classic
 * instance it answers 409. There is no personalization switch on these routes. Every route is a read, open to any
 * member of the instance.
 *
 * ## What the numbers are
 *
 * - A request is one call to the CDN. A site that renders on a server asks once for many visitors, so these are
 *   requests, not page views. `cachedRequests` were answered by a CDN cache and `originRequests` went to the origin.
 * - The AI numbers count only agents that name themselves in their user agent, so they are a floor.
 * - Days are UTC. `from` and `to` are `YYYY-MM-DD` and both are included; left out, the last 30 days. A window can
 *   be 400 days at most (400 otherwise). The API keeps a read for five minutes.
 * - Errors: 400 for a malformed or out-of-range query (the message says what to send), 503 when the environment
 *   has no analytics or it can't be reached right now.
 * - The results of experiences and the visitor engagement of a page or item (`getExperienceResults`,
 *   `getPageEngagement`, `getItemEngagement`) are in `personalizationMethods`.
 */
export class AnalyticsMethods {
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
                `Content usage analytics needs an instance on the new data model, and this instance is on the Classic data model.`);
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

    /**
     * The most requested items, pages and lists in the window, most requested first (`GET analytics/usage/top`).
     * Each row carries its `rank`, `type`, `key`, `id`, `title` (null when not found) and the request, cache and AI
     * counts. A page that was asked for by its path has the key `path:` and the path, and no `id`.
     *
     * @param query.type `item`, `page` or `list`. Left out, all three together.
     * @param query.locale Only requests for this locale, such as `en-us`. Left out, every locale.
     * @param query.take How many rows, 1 to 100 (the SDK keeps it within that). Left out, the API sends 20.
     */
    async getUsageTop(guid: string, query: UsageTopQuery = {}): Promise<TopContentResponse> {
        const queryParams = buildQueryString({
            from: query.from,
            to: query.to,
            locale: query.locale,
            type: query.type,
            take: query.take === undefined || query.take === null ? undefined : Math.min(Math.max(query.take, 1), MAX_USAGE_TOP_ROWS),
        });
        return await this.get<TopContentResponse>(guid, `analytics/usage/top${queryParams}`, `Unable to get the most requested content.`);
    }

    /**
     * One content item's usage: the window's totals and a row for every day, with zeros for a day without requests
     * (`GET analytics/usage/item/{contentID}`). Counts requests for the item itself; requests for a list or a page
     * that holds it are not the item's. Totals and days include `previewRequests`.
     */
    async getUsageItem(guid: string, contentID: number, query: UsageObjectQuery = {}): Promise<ContentUsageResponse> {
        const queryParams = buildQueryString({ from: query.from, to: query.to, locale: query.locale });
        return await this.get<ContentUsageResponse>(guid, `analytics/usage/item/${contentID}${queryParams}`, `Unable to get the usage of content item ${contentID}.`);
    }

    /**
     * One page's usage: the window's totals and a row for every day (`GET analytics/usage/page/{pageID}`). Counts
     * requests for the page by its ID; requests for the page by its path are not included (they show in
     * `getUsageTop` under a `path:` key).
     */
    async getUsagePage(guid: string, pageID: number, query: UsageObjectQuery = {}): Promise<ContentUsageResponse> {
        const queryParams = buildQueryString({ from: query.from, to: query.to, locale: query.locale });
        return await this.get<ContentUsageResponse>(guid, `analytics/usage/page/${pageID}${queryParams}`, `Unable to get the usage of page ${pageID}.`);
    }

    /**
     * All of the instance's CDN requests in the window: by kind of request (`byType`, which includes GraphQL,
     * sitemaps, assets and anything else, so nothing is left out of the totals), by who asked (`byTrafficClass`:
     * human, bot, aiAgent and unknown, always all four) and by day (`GET analytics/usage/summary`). There is no
     * locale filter.
     */
    async getUsageSummary(guid: string, window: UsageWindowQuery = {}): Promise<UsageSummaryResponse> {
        const queryParams = buildQueryString({ from: window.from, to: window.to });
        return await this.get<UsageSummaryResponse>(guid, `analytics/usage/summary${queryParams}`, `Unable to get the usage summary.`);
    }
}
