import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import { ManagementApiVersion, Options, RequestEvent } from "../models/options";
import { UnsupportedApiVersionError } from "../models/exception";
import { commentsQuery } from "../util/queryString";
import { CLASSIC_DATA_MODEL, InstanceDataModel, dataModelCacheFor, toInstanceDataModel } from "./dataModel";

/** v2 was renumbered to v3 and no longer exists on the Management API. */
function assertSupportedApiVersion(options: Options) {
    if ((options?.apiVersion as string) === "v2") {
        throw new UnsupportedApiVersionError(
            `apiVersion "v2" no longer exists on the Management API. Use apiVersion "v3" (or "auto", the default) for instances on the new data model.`);
    }
}

/** The comments of a v3 workflow body: `{}` when there is no comment, as `commentsQuery` leaves it out on v1. */
function commentsBody(comments?: string | null): { comments?: string } {
    return comments == null || comments === "" ? {} : { comments };
}

export class ClientInstance {

    _options: Options
    _httpsAgent: any;

    constructor(options: Options) {
        this._options = options;
        assertSupportedApiVersion(options);

        // Local development only: trust any certificate when NODE_TLS_REJECT_UNAUTHORIZED=0. Loaded lazily so a
        // browser bundle never needs Node's https module.
        if (typeof process !== "undefined" && process.env?.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const https = require('https');
            this._httpsAgent = new https.Agent({
                rejectUnauthorized: false
            });
        }
    }

    /**
     * Figure out the Base Url, which can be overriden using options.baseUrl
     *
     * @param {string} guid
     * @returns {string}
     * @memberof ClientInstance
     */
    determineBaseUrl(guid: string): string {

        //if we have a baseUrl overridden, use it
        if (this._options.baseUrl) return this._options.baseUrl

        var separator = guid.split('-');

        //determine the base url based on the GUID
        if (separator[1] === 'd') {
            return "https://mgmt-dev.aglty.io";
        }
        else if (separator[1] === 'u') {
            return "https://mgmt.aglty.io";
        }
        else if(separator[1] === 'us2'){
            return "https://mgmt-usa2.aglty.io";
        }
        else if (separator[1] === 'c') {
            return "https://mgmt-ca.aglty.io";
        }
        else if (separator[1] === 'e') {
            return "https://mgmt-eu.aglty.io";
        }
        else if (separator[1] === 'a') {
            return "https://mgmt-aus.aglty.io";
        }

        return "https://mgmt.aglty.io";
    }

    /** The base URL of an instance's calls on one API version. */
    instanceBaseUrl(guid: string, apiVersion: ManagementApiVersion = "v1"): string {
        return `${this.determineBaseUrl(guid)}/api/${apiVersion}/instance/${guid}`;
    }

    /**
     * The axios instance for an instance's calls. Without `apiVersion` it is v1, as in 1.x; the execute methods
     * below pass the version `resolveApiVersion` picked.
     */
    getInstance(guid: string, apiVersion: ManagementApiVersion = "v1"): AxiosInstance {
        return this.observe(this.createInstance(guid, apiVersion), apiVersion);
    }

    private createInstance(guid: string, apiVersion: ManagementApiVersion): AxiosInstance {
        let instance = axios.create({
            baseURL: this.instanceBaseUrl(guid, apiVersion),
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            httpsAgent: this._httpsAgent,
            timeout: this._options.timeoutMs ?? 0
        })
        return instance;
    }

    /** Reports each request to `options.onRequest`, when it is set. */
    private observe(instance: AxiosInstance, apiVersion: ManagementApiVersion): AxiosInstance {
        const hook = this._options.onRequest;
        if (!hook) return instance;
        const started = new WeakMap<object, number>();
        const report = (config: any, status: number | undefined) => {
            if (!config) return;
            const event: RequestEvent = {
                method: String(config.method ?? "get").toUpperCase(),
                url: `${config.baseURL ?? ""}/${config.url ?? ""}`,
                apiVersion,
                status,
                durationMs: Date.now() - (started.get(config) ?? Date.now()),
                dataModelLookup: config.url === "data-model" ? true : undefined,
            };
            try { hook(event); } catch { /* a logging hook must not break the call */ }
        };
        instance.interceptors.request.use((config) => { started.set(config, Date.now()); return config; });
        instance.interceptors.response.use(
            (resp) => { report(resp.config, resp.status); return resp; },
            (err) => { report(err?.config, err?.response?.status); throw err; });
        return instance;
    }

    getAxiosInstance(guid: string): AxiosInstance{
        let baseUrl = this.determineBaseUrl(guid);
        let instance = axios.create({
            baseURL: `${baseUrl}/api/v1`,
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            httpsAgent: this._httpsAgent,
            timeout: this._options.timeoutMs ?? 0
        })
        return this.observe(instance, "v1");
    }

    /**
     * The instance's data model, asked of the API (`GET /api/v1/instance/{guid}/data-model`, which answers on v1
     * for every instance). An API without that endpoint answers 404 and has no instances on the new data model, so
     * that is the classic data model. Any other failure throws.
     */
    async lookupDataModel(guid: string): Promise<InstanceDataModel> {
        try {
            const resp = await this.getInstance(guid, "v1").get("data-model", {
                headers: {
                    'Authorization': `Bearer ${this._options.token}`,
                    'Cache-Control': 'no-cache'
                }
            });
            return toInstanceDataModel(resp.data);
        } catch (err) {
            if ((err as any)?.response?.status === 404) return CLASSIC_DATA_MODEL;
            throw err;
        }
    }

    /**
     * The API version for an instance's calls. A pinned `options.apiVersion` is used as it is. With `auto` (the
     * default) it is the version the instance's data model needs, looked up once and remembered for these options;
     * while the lookup fails, v1 (what every classic instance uses, and it still reads an instance on the new data
     * model; a write the API refuses there is sent again once the lookup answers, see `send`).
     */
    async resolveApiVersion(guid: string, refresh = false): Promise<ManagementApiVersion> {
        assertSupportedApiVersion(this._options);
        const pinned = this._options.apiVersion;
        if (pinned === "v1" || pinned === "v3") return pinned;
        const model = await dataModelCacheFor(this._options).get(guid, () => this.lookupDataModel(guid), refresh);
        return model?.apiVersion ?? "v1";
    }

    /**
     * Sends one instance call on the version `resolveApiVersion` picks. With `auto`, a 409 means the API may have
     * refused the version (a v1 write on the new data model, or a v3 call on a classic instance): the data model
     * is asked for again, and only when it now names the other version is the call sent once more on it. Nothing
     * reads the error text. Every other answer, and a 409 the data model doesn't explain, is returned or thrown as
     * the API gave it. `call` is told the version it is sending on, for a call whose request differs by version; it
     * runs again for the second send, so that request is built for the other version.
     */
    private async send(guid: string, call: (instance: AxiosInstance, version: ManagementApiVersion) => Promise<AxiosResponse>): Promise<AxiosResponse> {
        const version = await this.resolveApiVersion(guid);
        try {
            return await call(this.getInstance(guid, version), version);
        } catch (err) {
            if (this._options.apiVersion === "v1" || this._options.apiVersion === "v3") throw err;
            if ((err as any)?.response?.status !== 409) throw err;
            const now = await this.resolveApiVersion(guid, true);
            if (now === version) throw err;
            return await call(this.getInstance(guid, now), now);
        }
    }

    private headers(token: string) {
        return {
            'Authorization': `Bearer ${token}`,
            'Cache-Control': 'no-cache'
        };
    }

    async executeServerGet(apiPath: string, guid: string, token: string){
        let instance = this.getAxiosInstance(guid);
        return await instance.get(apiPath, { headers: this.headers(token) });
    }

    async executeGet(apiPath: string, guid: string, token: string) {
        return await this.send(guid, (instance) => instance.get(apiPath, { headers: this.headers(token) }));
    }

    async executeDelete(apiPath: string, guid: string, token: string, data?: any) {
        return await this.send(guid, (instance) => instance.delete(apiPath, { headers: this.headers(token), data: data }));
    }

    /** `config` adds axios settings to the call (an upload's progress callback, a timeout); the auth headers stay. */
    async executePost(apiPath: string, guid: string, token: string, data: any, config?: AxiosRequestConfig) {
        return await this.send(guid, (instance) => instance.post(apiPath, data, { ...config, headers: { ...(config?.headers as any), ...this.headers(token) } }));
    }

    /**
     * A workflow call on one content item or page (publish, unpublish, request approval, approve, decline). On v3 it
     * is a POST with `{ comments }` in the body; on v1 it is a GET with `?comments=`. No comment sends none on either.
     */
    async executeWorkflow(apiPath: string, guid: string, token: string, comments?: string | null) {
        return await this.send(guid, (instance, version) => version === "v1"
            ? instance.get(`${apiPath}${commentsQuery(comments)}`, { headers: this.headers(token) })
            : instance.post(apiPath, commentsBody(comments), { headers: this.headers(token) }));
    }

    /**
     * Deletes one content item or page. On v3 the comment is `{ comments }` in the DELETE's JSON body; on v1 it is
     * `?comments=` and there is no body. No comment sends none on either (`{}` on v3, as in `executeWorkflow`).
     */
    async executeDeleteWithComments(apiPath: string, guid: string, token: string, comments?: string | null) {
        return await this.send(guid, (instance, version) => version === "v1"
            ? instance.delete(`${apiPath}${commentsQuery(comments)}`, { headers: this.headers(token) })
            : instance.delete(apiPath, { headers: { ...this.headers(token), 'Content-Type': 'application/json' }, data: commentsBody(comments) }));
    }

    /**
     * A workflow call on several content items or pages: a POST on both versions. On v3 the IDs, the operation and
     * the comments are in the body; on v1 the IDs and the operation are in the query string, and the comments are
     * not sent, because v1 doesn't take any there.
     */
    async executeBatchWorkflow(apiPath: string, guid: string, token: string, idsName: "contentIDs" | "pageIDs", ids: number[], operation: string, comments?: string | null) {
        return await this.send(guid, (instance, version) => version === "v1"
            ? instance.post(`${apiPath}?${idsName}=${ids.join(',')}&operation=${operation}`, null, { headers: this.headers(token) })
            : instance.post(apiPath, { [idsName]: ids, operation, ...commentsBody(comments) }, { headers: this.headers(token) }));
    }

    /**
     * The calls below are for routes that exist on API v3 only (personalization). They always use v3, whatever
     * `options.apiVersion` says, and don't retry on a 409: there a 409 is the API's answer about the data
     * (a blocking experience), not about the API version.
     */
    async executeV3Get(apiPath: string, guid: string, token: string, config?: AxiosRequestConfig) {
        return await this.getInstance(guid, "v3").get(apiPath, { ...config, headers: this.headers(token) });
    }

    async executeV3Post(apiPath: string, guid: string, token: string, data?: any) {
        return await this.getInstance(guid, "v3").post(apiPath, data, { headers: this.headers(token) });
    }

    async executeV3Put(apiPath: string, guid: string, token: string, data?: any) {
        return await this.getInstance(guid, "v3").put(apiPath, data, { headers: this.headers(token) });
    }

    async executeV3Delete(apiPath: string, guid: string, token: string) {
        return await this.getInstance(guid, "v3").delete(apiPath, { headers: this.headers(token) });
    }

    /**
     * The instance's data model for a v3-only method: the answer remembered for these options, or asked of the
     * API once. `undefined` when the lookup failed (the caller goes on and lets the API answer). Not used when
     * `options.apiVersion` is pinned to `v3`, which means "no lookup".
     */
    async knownDataModel(guid: string): Promise<InstanceDataModel | undefined> {
        return await dataModelCacheFor(this._options).get(guid, () => this.lookupDataModel(guid));
    }
}
