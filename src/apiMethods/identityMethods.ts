import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { Exception } from "../models/exception";
import { IdentityAdoptEntry, IdentityAdoptResult, IdentityKind, IdentityLookupResult } from "../models/identity";

/** The most GUIDs one lookup or adopt call takes (the API refuses more with 400). */
export const MAX_IDENTITY_ENTRIES_PER_REQUEST = 250;

/**
 * Permanent GUIDs (PROD-3533): find rows by GUID, and give existing rows the GUIDs of their source rows in another
 * instance, so a sync between instances matches by GUID instead of by a mapping file. Read a row's GUID from its
 * `guid` (`properties.guid` on items and pages). Routes: `POST identity/lookup` and `POST identity/adopt`.
 */
export class IdentityMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * Which rows of one kind have these GUIDs. `stored` is false when the instance doesn't store GUIDs yet.
     * At most `MAX_IDENTITY_ENTRIES_PER_REQUEST` GUIDs per call.
     */
    async lookup(guid: string, kind: IdentityKind, guids: string[]): Promise<IdentityLookupResult> {
        if (guids.length > MAX_IDENTITY_ENTRIES_PER_REQUEST) {
            throw new Exception(`Cannot look up more than ${MAX_IDENTITY_ENTRIES_PER_REQUEST} GUIDs at a time.`);
        }
        try {
            const resp = await this._clientInstance.executePost(`identity/lookup`, guid, this._options.token, { kind, guids });
            return resp.data as IdentityLookupResult;
        } catch (err) {
            throw new Exception(`Unable to look up ${kind} GUIDs.`, err);
        }
    }

    /**
     * Gives existing rows the GUIDs of their source rows in another instance. Instance admins only. Each row is done
     * on its own: a GUID another row already has is not taken from it (`conflict`). At most
     * `MAX_IDENTITY_ENTRIES_PER_REQUEST` entries per call.
     */
    async adopt(guid: string, items: IdentityAdoptEntry[]): Promise<IdentityAdoptResult[]> {
        if (items.length > MAX_IDENTITY_ENTRIES_PER_REQUEST) {
            throw new Exception(`Cannot adopt more than ${MAX_IDENTITY_ENTRIES_PER_REQUEST} GUIDs at a time.`);
        }
        try {
            const resp = await this._clientInstance.executePost(`identity/adopt`, guid, this._options.token, { items });
            return resp.data as IdentityAdoptResult[];
        } catch (err) {
            throw new Exception(`Unable to adopt GUIDs.`, err);
        }
    }
}
