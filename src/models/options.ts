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

   // locale!: string | null;
    token!: string;
    baseUrl!: string | null;
    refresh_token!: string;
    duration!: number | 3000;
    retryCount!: number | 500;

    /**
     * Which Management API version instance calls use. Defaults to `auto` (see `ApiVersionOption`). Set `v1` to get
     * exactly the requests the 1.x SDK sent. Calls that aren't for an instance (`serverUserMethods`) always use v1.
     */
    apiVersion?: ApiVersionOption;
}
