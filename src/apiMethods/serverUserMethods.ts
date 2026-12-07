import { Exception } from "../models/exception";
import { Options } from "../models/options";
import { ServerUser } from "../models/serverUser";
import { ClientInstance } from "./clientInstance";

export class ServerUserMethods{
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options){
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * The signed-in user (the token's), across instances. `guid` only picks the region's API host.
     */
    async me(guid: string){
        try{
            let apiPath = `users/me`;
            const resp = await this._clientInstance.executeServerGet(apiPath, guid, this._options.token);

            return resp.data as ServerUser;
        } catch(err){
            throw new Exception('Unable to retrieve user information.', err);
        }
    }

    /**
     * Another user by their server user ID. `guid` only picks the region's API host.
     */
    async you(guid: string, serverUserID: number){
        try{
            let apiPath = `users/you?srvUserID=${serverUserID}`
            const resp = await this._clientInstance.executeServerGet(apiPath, guid, this._options.token);

            return resp.data as ServerUser;
        } catch(err){
            throw new Exception('Unable to retrieve user information.', err);
        }
    }
}