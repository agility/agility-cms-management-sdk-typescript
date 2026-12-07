import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { AssetMediaList, Media } from "../models/media";
import { Exception } from "../models/exception";
import { assetGalleries } from "../models/assetGalleries";
import { assetMediaGrouping } from "../models/assetMediaGrouping";
import { assetContainer } from "../models/assetContainer";
import { UploadInput, isTransient, prepareUpload } from "./upload";
import { UploadFileOptions, UploadedFile } from "../models/upload";

export class AssetMethods{
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options){
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    async deleteFile(mediaID: number, guid: string){
        try{
          let apiPath = `asset/delete/${mediaID}`;
          const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);;
          return resp.data as string;
        } catch(err){
            throw new Exception(`Unable to delete the media for mediaID: ${mediaID}`, err);
        }
    }

    async moveFile(mediaID: number, newFolder: string, guid: string){
        try{
          let folder = encodeURIComponent(newFolder)
          let apiPath = `asset/move/${mediaID}?newFolder=${folder}`;

          const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);
          return resp.data as Media;
        } catch(err){
            throw new Exception(`Unable to move the media for mediaID: ${mediaID}`, err);
        }
    }

    async getMediaList(pageSize: number, recordOffset: number, guid: string){
        try{
            let apiPath = `asset/list?pageSize=${pageSize}&recordOffset=${recordOffset}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as AssetMediaList;
        } catch(err){
            throw new Exception(`Unable to retrieve assets for the website.`, err);
        }
    }

    async getGalleries(guid: string, search: string = null, pageSize: number = null, rowIndex: number = null){
        try{
            let apiPath = `asset/galleries?search=${search}&pageSize=${pageSize}&rowIndex=${rowIndex}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetGalleries;
        } catch(err){
            throw new Exception(`Unable to retrieve galleries for the website.`, err);
        }
    }

    async getGalleryById(guid: string, id: number){
        try{
            let apiPath = `/asset/gallery/${id}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetMediaGrouping
        } catch(err){
            throw new Exception(`Unable to retrieve gallery for id ${id}`, err);
        }
    }

    async getGalleryByName(guid: string, galleryName: string){
        try{
            let apiPath = `/asset/gallery?galleryName=${galleryName}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetMediaGrouping
        } catch(err){
            throw new Exception(`Unable to retrieve gallery for name ${galleryName}`, err);
        }
    }

    async getDefaultContainer(guid: string){
        try{
            let apiPath = `/asset/container`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetContainer;
        } catch(err){
            throw new Exception(`Unable to retrieve container for guid ${guid}`, err);
        }
    }

    async saveGallery(guid: string, gallery: assetMediaGrouping){
        try{
            let apiPath = `/asset/gallery`;

            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, gallery);
            return resp.data as assetMediaGrouping;
        } catch(err){
            throw new Exception(`Unable to save gallery`, err);
        }
    }

    async deleteGallery(guid: string, id: number){
        try{
            let apiPath = `/asset/gallery/${id}`

            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);
            return resp.data as string;
        } catch(err){
            throw new Exception(`Unable to delete gallery for id ${id}`, err);
        }
    }

    async getAssetByID(mediaID: number, guid: string){
        try{
          let apiPath = `asset/${mediaID}`;
          const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

          return resp.data as Media;
        } catch(err){
            throw new Exception(`Unable to retrieve asset for mediaID ${mediaID}`, err);
        }
    }

    async getAssetByUrl(url: string, guid: string){
        try{
            let apiPath = `asset?url=${url}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Media;
        } catch(err){
            throw new Exception(`Unable to retrieve asset for url ${url}`, err);
        }
    }

    /**
     * Uploads one file to the instance's media and returns the created media item (with its `edgeUrl`).
     *
     * `file` is a path (Node), a Blob or File (browser or Node), a Buffer or byte array, or a readable stream. The
     * file name comes from the path or the File unless `options.fileName` is given; the content type from
     * `options.contentType`, the Blob, or the file name's extension. A path is streamed from disk on Node 19.8+.
     *
     * It goes through the Management API's `asset/upload` (multipart), so the largest file is whatever the API
     * host accepts (see the README). Transient failures (no answer, 429, 502, 503, 504) are sent again up to
     * `options.retries` times (default 2), waiting 1 s, then 2 s, and so on. A 4xx is thrown at once with the
     * API's message.
     */
    async uploadFile(guid: string, file: UploadInput, options: UploadFileOptions = {}): Promise<UploadedFile> {
        const prepared = await prepareUpload(file, options.fileName, options.contentType);
        if (prepared.size === 0) throw new Exception(`Unable to upload ${prepared.fileName}: the file is empty.`);

        const params = new URLSearchParams();
        params.set("folderPath", normalizeFolder(options.folder));
        params.set("groupingID", String(options.galleryID ?? -1));
        if (options.focalX != null) params.set("focalX", String(options.focalX));
        if (options.focalY != null) params.set("focalY", String(options.focalY));
        const apiPath = `asset/upload?${params.toString()}`;

        const retries = Math.max(0, options.retries ?? 2);
        const started = Date.now();
        for (let attempt = 0; ; attempt++) {
            const form = new FormData();
            form.append("files", prepared.blob, prepared.fileName);
            if (options.assetGuid) form.append("guid", options.assetGuid);
            try {
                const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, form, {
                    timeout: options.timeoutMs ?? 0,
                    onUploadProgress: options.onProgress
                        ? (e: any) => options.onProgress!({ loaded: e.loaded ?? 0, total: e.total ?? prepared.size, attempt })
                        : undefined,
                });
                const media = (resp.data as Media[] | null)?.[0];
                if (!media) throw new Exception(`Unable to upload ${prepared.fileName}: the API returned no media item.`);
                return { ...media, uploadedBytes: prepared.size, contentTypeSent: prepared.contentType, attempts: attempt + 1, durationMs: Date.now() - started };
            } catch (err) {
                if (err instanceof Exception) throw err;
                if (attempt < retries && isTransient(err)) {
                    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
                    continue;
                }
                throw new Exception(`Unable to upload ${prepared.fileName} (${prepared.size} bytes) to ${normalizeFolder(options.folder)}.`, err as Error);
            }
        }
    }

    /**
 * Uploads a file to the specified folder path.
 *
 * @param {*} formData - FormData object that axios is expecting for the Upload.
 * @param {string} agilityFolderPath
 * @param {string} guid
 * @param {number} [groupingID=-1]
 * @returns
 * @memberof AssetMethods
 */
    /** @deprecated Use `uploadFile`, which builds the form, picks the content type, retries and reports progress. Kept from 2.x. */
    async upload(formData: any, agilityFolderPath: string, guid: string, groupingID: number = -1){
        try{
            let apiPath = `asset/upload?folderPath=${agilityFolderPath}&groupingID=${groupingID}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, formData);

            return resp.data as Media[];
        } catch(err){
            throw new Exception(`Unable to upload media.`, err);
        }
    }

    async createFolder(originKey: string, guid: string){
        try{
            let apiPath = `asset/folder?originKey=${originKey}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            return resp.data as Media;
        } catch(err){
            throw new Exception('Unable to create folder.', err);
        }
    }

    async deleteFolder(originKey: string, guid: string, mediaID: number = 0){
        try{
            let apiPath = `asset/folder/delete?originKey=${originKey}&mediaID=${mediaID}`;
            await this._clientInstance.executePost(apiPath, guid, this._options.token, null);
        } catch(err){
            throw new Exception('Unable to delete folder.', err);
        }
    }

    async renameFolder(folderName: string, newFolderName: string, guid: string, mediaID: number = 0){
        try{
            let apiPath = `asset/folder/rename?folderName=${folderName}&newFolderName=${newFolderName}&mediaID=${mediaID}`;
            await this._clientInstance.executePost(apiPath, guid, this._options.token, null);
        } catch(err){
            throw new Exception('Unable to rename folder.', err);
        }
    }
}

/** A media folder as `asset/upload` takes it: no leading or trailing slash; the root is "/". */
export function normalizeFolder(folder?: string | null): string {
    const trimmed = (folder ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    return trimmed === "" ? "/" : trimmed;
}
