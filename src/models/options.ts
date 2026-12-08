/**
 * The Management API version an instance's calls go to.
 *
 * - `v1`: the API for instances on the classic data model. On an instance on the new data model v1 still reads, but
 *   the API refuses every write (409).
 * - `v2`: the API for instances on the new data model. The API refuses every v2 call for a classic instance (409).
 *
 * Both versions have the same routes and the same request and response bodies; only the `/api/vN/` segment differs.
 */
export type ManagementApiVersion = "v1" | "v2";

/**
 * How the client picks the API version for an instance:
 * - `auto` (the default): ask the API once per instance (`GET /api/v1/instance/{guid}/data-model`), remember the
 *   answer for this `Options` object, and use v2 for an instance on the new data model and v1 otherwise. An API
 *   that doesn't have that endpoint (404) has no instances on the new data model, so that is v1.
 * - `v1` or `v2`: always that version, with no lookup.
 */
export type ApiVersionOption = "auto" | ManagementApiVersion;

export class Options {

    /** The bearer token: a personal access token, or an OAuth access token. Required. */
    token!: string;
    /** Use this Management API host instead of the one picked from the instance GUID's region suffix. */
    baseUrl?: string | null;
    /** @deprecated Never read by the SDK. Refresh the token yourself and set `token`. */
    refresh_token?: string;
    /** Wait between batch checks while a method waits for its batch, ms. Default 2000. */
    duration?: number;
    /** Most batch checks before a method stops waiting (`BatchTimeoutError`). Default 300. */
    retryCount?: number;

    /**
     * Which Management API version instance calls use. Defaults to `auto` (see `ApiVersionOption`). Set `v1` to get
     * exactly the requests the 2.x SDK sent. Calls that aren't for an instance (`serverUserMethods`) always use v1.
     */
    apiVersion?: ApiVersionOption;

    /** Give up a request after this many ms. Default: no limit (2.x behaviour). `uploadFile` takes its own. */
    timeoutMs?: number;

    /**
     * Called after every request the client sends, for logging and debugging: its method, the URL, the API version, the status (undefined when there was no answer) and how long it took. Never given the
     * token or the body. An error thrown here is ignored.
     */
    onRequest?: (event: RequestEvent) => void;
}

/** What `Options.onRequest` is told about one request. */
export interface RequestEvent {
    method: string;
    /** The full request URL. The token is sent in a header and is never part of it. */
    url: string;
    apiVersion: ManagementApiVersion;
    status?: number;
    durationMs: number;
    /** True for the client's own data model lookup. */
    dataModelLookup?: boolean;
}
