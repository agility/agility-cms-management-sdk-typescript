import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { Model } from "../models/model";
import { ModelAvailability } from "../models/modelAvailability";
import { Exception } from "../models/exception";

export class ModelMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * One content or component model by its ID, with its fields (`guid` and `allowVariants` on the new data model).
     */
    async getContentModel(id: number, guid: string) {
        try {
            let apiPath = `model/${id}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Model;
        } catch (err) {
            throw new Exception(`Unable to retrieve model for id: ${id}.`, err);
        }
    }

    /**
     * One model by its reference name.
     */
    async getModelByReferenceName(referenceName: string, guid: string) {
        try {
            let apiPath = `model/${referenceName}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            // `model/availability` is the instance's availability list, so a model whose reference name
            // is "availability" (any case) can't be read by name. Fail clearly instead of returning the
            // list as a Model.
            if (Array.isArray(resp.data)) {
                throw new Error(`"${referenceName}" is a reserved route (the match ignores case), so this model can't be read by reference name. Find its ID with getContentModules and read it with getContentModel.`);
            }
            return resp.data as Model;
        } catch (err) {
            throw new Exception(`Unable to retrieve model for referenceName: ${referenceName}.`, err);
        }
    }

    /**
     * Every content model; component models too with `includeModules`. Same as `getContentModels`, kept from 2.x.
     * @deprecated Use `getContentModels`, the same call with a clearer name.
     */
    async getContentModules(includeDefaults: boolean, guid: string, includeModules: boolean = false) {
        try {
            let apiPath = `model/list/${includeDefaults}?includeModules=${includeModules}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Model[];
        } catch (err) {
            throw new Exception(`Unable to retrieve content modules.`, err);
        }
    }

    /**
     * Every component model. Same as `getComponentModels`, kept from 2.x.
     * @deprecated Use `getComponentModels`, the same call with a clearer name.
     */
    async getPageModules(includeDefault: boolean, guid: string) {
        try {
            let apiPath = `model/list-page-modules/${includeDefault}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Model[];
        } catch (err) {
            throw new Exception(`Unable to retrieve page modules.`, err);
        }
    }

    /**
     * Creates (`id` 0) or saves a content or component model and returns it.
     */
    async saveModel(model: Model, guid: string) {
        try {
            let apiPath = `model`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, model);

            return resp.data as Model;
        } catch (err) {
            throw new Exception(`Unable to save the model.`, err);
        }
    }

    /**
     * The availability rules of one component model: who can add it, and where it can go.
     * A model with no rules comes back with `addableBy` and `allowedIn` both `null`.
     */
    async getModelAvailability(modelID: number, guid: string) {
        try {
            let apiPath = `model/${modelID}/availability`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ModelAvailability;
        } catch (err) {
            throw new Exception(`Unable to retrieve availability for model id: ${modelID}.`, err);
        }
    }

    /** The availability rules of every model on the instance that has any rule. */
    async getAllModelAvailability(guid: string) {
        try {
            let apiPath = `model/availability`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            // Anything but a list (an older API answering with a model named "availability", a proxy
            // page, a null body) is an error. Returning [] would read as "no rules", and a sync could
            // copy that and clear another instance's rules.
            if (!Array.isArray(resp.data)) {
                throw new Error(`The response is not a list of availability rules. The Management API may be too old for component availability.`);
            }
            return resp.data as ModelAvailability[];
        } catch (err) {
            throw new Exception(`Unable to retrieve model availability.`, err);
        }
    }

    /**
     * Save the availability rules of one component model and return them as saved.
     * A group (`addableBy`, `allowedIn`) left out or `null` keeps its stored rules; an object replaces
     * them; an object whose lists are all empty clears them.
     */
    async saveModelAvailability(modelID: number, availability: ModelAvailability, guid: string) {
        try {
            let apiPath = `model/${modelID}/availability`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, availability);

            return resp.data as ModelAvailability;
        } catch (err) {
            throw new Exception(`Unable to save availability for model id: ${modelID}.`, err);
        }
    }

    /**
     * Deletes a model. Refused (409) when it is still in use.
     */
    async deleteModel(id: number, guid: string) {
        try {
            let apiPath = `model/${id}`;
            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);

            return resp.data as string;
        } catch (err) {
            throw new Exception(`Unable to delete the model`, err);
        }
    }

    /** Every content model; component models too with `includeComponents`. Default models only with `includeDefaults`. */
    async getContentModels(guid: string, options: { includeDefaults?: boolean; includeComponents?: boolean } = {}) {
        return this.getContentModules(options.includeDefaults ?? false, guid, options.includeComponents ?? false);
    }

    /** Every component model. Default models only with `includeDefaults`. */
    async getComponentModels(guid: string, options: { includeDefaults?: boolean } = {}) {
        return this.getPageModules(options.includeDefaults ?? false, guid);
    }
}
