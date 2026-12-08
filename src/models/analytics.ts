// Content usage analytics (PROD-3288): how often an instance's content is requested through the CDN.
// The shapes follow the Management API's `analytics/usage` routes.

/**
 * The days of a usage read, as `YYYY-MM-DD` (UTC). Both ends are included. Left out, the last 30 days up to
 * today. With only `from`, the window runs 30 days on from it (never past today); with only `to`, it starts 29
 * days before it. A window can be 400 days at most.
 */
export interface UsageWindowQuery {
    /** The first day. */
    from?: string;
    /** The last day, included. */
    to?: string;
}

/** The query of `getUsageItem` and `getUsagePage`: the window, and optionally one locale. */
export interface UsageObjectQuery extends UsageWindowQuery {
    /** Only requests for this locale, such as `en-us`. It must be one of the instance's locales (400 otherwise). Left out, every locale. */
    locale?: string;
}

/** The kinds of content `getUsageTop` can rank. */
export type UsageTopType = "item" | "page" | "list";

/** The query of `getUsageTop`. */
export interface UsageTopQuery extends UsageObjectQuery {
    /** `item`, `page` or `list`. Left out, all three together. */
    type?: UsageTopType;
    /** How many rows, 1 to 100. Left out, the API sends 20. */
    take?: number;
}

/** The days a usage read covers (UTC, both ends included). */
export interface UsageWindow {
    /** The first day, `YYYY-MM-DD`. */
    from: string;
    /** The last day, `YYYY-MM-DD`. */
    to: string;
    days: number;
}

/**
 * Requests and bytes, and how many requests a CDN cache answered. A request is one call a caller made to the
 * CDN; the hop from a CDN location to its shield is not counted again.
 */
export interface UsageCounts {
    requests: number;
    bytes: number;
    /** Requests a CDN cache answered, at the edge or at the shield. */
    cachedRequests: number;
    /** Requests that went to the origin. */
    originRequests: number;
    /** `cachedRequests / requests`, from 0 to 1. Null when there were no requests. */
    cacheHitRatio: number | null;
}

/** Usage of one content object, with the requests AI agents made. */
export interface ObjectUsageCounts extends UsageCounts {
    /** Requests by crawlers that collect content for AI training or an AI search index. */
    aiCrawlerRequests: number;
    /** Requests by AI assistants fetching for a person at the time they asked. */
    aiAssistantRequests: number;
    /**
     * `(aiCrawlerRequests + aiAssistantRequests) / requests`, from 0 to 1. A floor: only agents that name
     * themselves in their user agent are counted. Null when there were no requests.
     */
    aiShare: number | null;
}

/** One row of the most requested content. */
export interface TopContentItem extends ObjectUsageCounts {
    /** The place in the list, from 1. */
    rank: number;
    /** `item`, `page` or `list`. */
    type: string;
    /**
     * What the request named: the content ID of an item, the page ID of a page (or `path:` and a path when the
     * page was asked for by its path), the reference name of a list in lower case.
     */
    key: string;
    /** The content ID or page ID, when the key is one. Null for a page asked for by path, and for a list. */
    id?: number | null;
    /** The item's title, the page's name or the list's name. Null when it was not found. */
    title?: string | null;
}

/** The most requested items, pages and lists of the instance in a window (`getUsageTop`). */
export interface TopContentResponse {
    window: UsageWindow;
    /** The locale the numbers are for. Null for every locale. */
    locale?: string | null;
    /** `item`, `page` or `list`. Null for all three together. */
    type?: string | null;
    /** The most rows asked for. */
    take: number;
    /** Most requested first. */
    items: TopContentItem[];
    /** When the numbers were read. A read is kept for five minutes. */
    generatedUtc: string;
}

/** One day of one content object's usage. */
export interface ObjectUsageDay extends ObjectUsageCounts {
    /** The UTC day, `YYYY-MM-DD`. */
    day: string;
    /** Requests made through the preview API. */
    previewRequests: number;
}

/** The whole window of one content object's usage. */
export interface ObjectUsageTotals extends ObjectUsageCounts {
    /** Requests made through the preview API. */
    previewRequests: number;
}

/** One content item's or page's usage: the window's totals and a row for every day in it (`getUsageItem`, `getUsagePage`). */
export interface ContentUsageResponse {
    /** `item` or `page`. */
    type: string;
    /** The content ID or page ID. */
    id: number;
    /** The item's title or the page's name. Null when it was not found. */
    title?: string | null;
    window: UsageWindow;
    /** The locale the numbers are for. Null for every locale. */
    locale?: string | null;
    totals: ObjectUsageTotals;
    /** Every day of the window in order, with zeros for a day that had no requests. */
    daily: ObjectUsageDay[];
    generatedUtc: string;
}

/** Usage of everything of one kind. */
export interface UsageSummaryCounts extends UsageCounts {
    /** Requests by AI crawlers and AI assistants together. */
    aiRequests: number;
    /** `aiRequests / requests`, from 0 to 1. A floor. Null when there were no requests. */
    aiShare: number | null;
    /** Requests made through the preview API. */
    previewRequests: number;
}

/** One kind of request in the summary. */
export interface UsageByType extends UsageSummaryCounts {
    /**
     * `page`, `item`, `list`, `sitemap`, `graphql`, `asset`, `sync`, `gallery`, `contentmodels`,
     * `urlredirection`, `experiences`, or `other` for an API request that fits none of them.
     */
    type: string;
    /** How many different objects of the type were requested. */
    objects: number;
}

/** Requests by one kind of user agent, as the analytics database classifies it. */
export interface UsageByAgentClass {
    /** `browser-or-app`, `search-crawler`, `other-bot`, `ai-crawler`, `ai-assistant` or `unknown`. */
    agentClass: string;
    requests: number;
    bytes: number;
}

/** Requests by who asked: people, bots, AI agents, or no user agent at all. */
export interface UsageByTrafficClass {
    /**
     * `human` (browsers, apps, SDKs and site builds), `bot` (search crawlers and other bots), `aiAgent` (AI
     * crawlers and AI assistants) or `unknown` (no user agent). All four are always there.
     */
    trafficClass: string;
    requests: number;
    bytes: number;
    /** This class's share of the window's requests, from 0 to 1. Null when there were none. */
    share: number | null;
    /** The user agent classes that make up the traffic class, the ones that had requests. */
    agentClasses: UsageByAgentClass[];
}

/** One day of the summary. */
export interface UsageSummaryDay {
    /** The UTC day, `YYYY-MM-DD`. */
    day: string;
    requests: number;
    bytes: number;
    human: number;
    bot: number;
    aiAgent: number;
    unknown: number;
}

/** All of an instance's CDN requests in a window: by kind, by who asked, and by day (`getUsageSummary`). */
export interface UsageSummaryResponse {
    window: UsageWindow;
    totals: UsageSummaryCounts;
    /** Most requested first. Only the types that had requests. */
    byType: UsageByType[];
    /** `human`, `bot`, `aiAgent`, `unknown`, in that order. */
    byTrafficClass: UsageByTrafficClass[];
    /** Every day of the window in order, with zeros for a day that had no requests. */
    daily: UsageSummaryDay[];
    generatedUtc: string;
}
