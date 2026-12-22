import { UnsupportedApiVersionError } from "../models/exception";
import { ManagementApiVersion, Options } from "../models/options";

/** What the Management API says about an instance's data model (`GET /api/v1/instance/{guid}/data-model`). */
export interface InstanceDataModel {
    /** 1 = the classic data model, 2 = the new data model. */
    dataModelVersion: number;
    /** The API version calls for the instance must use. */
    apiVersion: ManagementApiVersion;
}

export const CLASSIC_DATA_MODEL: InstanceDataModel = { dataModelVersion: 1, apiVersion: "v1" };

/** How long a failed lookup is remembered before the API is asked again (the calls in between use v1). */
export const DATA_MODEL_FAILURE_TTL_MS = 30000;

/**
 * The data model answers for one `Options` object. Every method class of an `ApiClient` shares its `Options`, so
 * they share these answers: each instance is looked up once per client, and callers that ask at the same time share
 * one request.
 */
export class DataModelCache {
    private answers = new Map<string, InstanceDataModel>();
    private lookups = new Map<string, Promise<InstanceDataModel>>();
    private failures = new Map<string, number>();

    known(guid: string): InstanceDataModel | undefined {
        return this.answers.get(key(guid));
    }

    remember(guid: string, model: InstanceDataModel) {
        this.answers.set(key(guid), model);
        this.failures.delete(key(guid));
    }

    /**
     * The instance's data model: the remembered answer, or `lookup()`'s. `refresh` asks again even when an answer
     * is remembered (used when the API refused a call, to see whether the instance's data model changed).
     * Resolves to `undefined` when the lookup failed (now, or within the last `DATA_MODEL_FAILURE_TTL_MS`).
     * Throws `UnsupportedApiVersionError` when the API answered with a version this SDK can't call.
     */
    async get(guid: string, lookup: () => Promise<InstanceDataModel>, refresh = false): Promise<InstanceDataModel | undefined> {
        const k = key(guid);
        if (!refresh) {
            const known = this.answers.get(k);
            if (known) return known;
            const failedAt = this.failures.get(k);
            if (failedAt !== undefined && Date.now() - failedAt < DATA_MODEL_FAILURE_TTL_MS) return undefined;
        }

        let running = this.lookups.get(k);
        if (!running) {
            const done = () => { this.lookups.delete(k); };
            running = lookup().then(
                (model) => { done(); return model; },
                (err) => { done(); throw err; });
            this.lookups.set(k, running);
        }
        try {
            const model = await running;
            this.remember(guid, model);
            return model;
        } catch (err) {
            if (err instanceof UnsupportedApiVersionError) throw err;
            this.failures.set(k, Date.now());
            return undefined;
        }
    }
}

const key = (guid: string) => guid.trim().toLowerCase();

const caches = new WeakMap<object, DataModelCache>();

/** The answers shared by every method class built from these options. */
export function dataModelCacheFor(options: Options): DataModelCache {
    let cache = caches.get(options);
    if (!cache) {
        cache = new DataModelCache();
        caches.set(options, cache);
    }
    return cache;
}

/**
 * The API's answer as an `InstanceDataModel`; anything that isn't clearly the new data model is the classic one.
 * A Management API that still answers "v2" for the new data model has no v3 routes, so that throws: calling v3 on
 * it would only get a 400.
 */
export function toInstanceDataModel(data: any): InstanceDataModel {
    if (data?.apiVersion === "v2") {
        throw new UnsupportedApiVersionError(
            `This Management API serves the new data model on API v2, and this SDK calls it on v3. ` +
            `The Management API needs to be updated to one that has v3.`);
    }
    const newModel = data?.apiVersion === "v3" || Number(data?.dataModelVersion) === 2;
    return newModel ? { dataModelVersion: 2, apiVersion: "v3" } : CLASSIC_DATA_MODEL;
}
