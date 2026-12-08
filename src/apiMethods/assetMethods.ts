import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { AssetMediaList, Media } from "../models/media";
import { Exception } from "../models/exception";
import { assetGalleries } from "../models/assetGalleries";
import { assetMediaGrouping } from "../models/assetMediaGrouping";
import { assetContainer } from "../models/assetContainer";
import { PreparedUpload, UploadInput, isTransient, prepareUpload } from "./upload";
import { UploadFileOptions, UploadedFile } from "../models/upload";
import { DIRECT_BLOCK_SIZE, DIRECT_BLOCK_THRESHOLD, UploadUrlOffer, putToStorage } from "./directUpload";

export class AssetMethods{
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options){
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * Deletes one media file. Route: `DELETE asset/delete/{mediaID}`.
     */
    async deleteFile(mediaID: number, guid: string){
        try{
          let apiPath = `asset/delete/${mediaID}`;
          const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);;
          return resp.data as string;
        } catch(err){
            throw new Exception(`Unable to delete the media for mediaID: ${mediaID}`, err);
        }
    }

    /**
     * Moves a media file to another folder (a path such as `images/heroes`) and returns it. Refused (400) when a
     * file of that name is already there.
     */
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

    /**
     * One page of the instance's media, newest first: `pageSize` at most 250, from `recordOffset`. See
     * `iterateMedia` to walk all of it.
     */
    async getMediaList(pageSize: number, recordOffset: number, guid: string){
        try{
            let apiPath = `asset/list?pageSize=${pageSize}&recordOffset=${recordOffset}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as AssetMediaList;
        } catch(err){
            throw new Exception(`Unable to retrieve assets for the website.`, err);
        }
    }

    /**
     * The instance's galleries, optionally filtered by `search`, one page at a time.
     */
    async getGalleries(guid: string, search: string = null, pageSize: number = null, rowIndex: number = null){
        try{
            let apiPath = `asset/galleries?search=${search}&pageSize=${pageSize}&rowIndex=${rowIndex}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetGalleries;
        } catch(err){
            throw new Exception(`Unable to retrieve galleries for the website.`, err);
        }
    }

    /**
     * One gallery by its ID (its `mediaGroupingID`), with its media. 404 when there is none.
     */
    async getGalleryById(guid: string, id: number){
        try{
            let apiPath = `/asset/gallery/${id}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetMediaGrouping
        } catch(err){
            throw new Exception(`Unable to retrieve gallery for id ${id}`, err);
        }
    }

    /**
     * One gallery by its name. 404 when there is none.
     */
    async getGalleryByName(guid: string, galleryName: string){
        try{
            let apiPath = `/asset/gallery?galleryName=${galleryName}`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetMediaGrouping
        } catch(err){
            throw new Exception(`Unable to retrieve gallery for name ${galleryName}`, err);
        }
    }

    /**
     * The instance's media container: where its files are stored and served from.
     */
    async getDefaultContainer(guid: string){
        try{
            let apiPath = `/asset/container`;

            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);
            return resp.data as assetContainer;
        } catch(err){
            throw new Exception(`Unable to retrieve container for guid ${guid}`, err);
        }
    }

    /**
     * Creates a gallery (no `mediaGroupingID`) or saves one, and returns it.
     */
    async saveGallery(guid: string, gallery: assetMediaGrouping){
        try{
            let apiPath = `/asset/gallery`;

            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, gallery);
            return resp.data as assetMediaGrouping;
        } catch(err){
            throw new Exception(`Unable to save gallery`, err);
        }
    }

    /**
     * Deletes a gallery.
     */
    async deleteGallery(guid: string, id: number){
        try{
            let apiPath = `/asset/gallery/${id}`

            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);
            return resp.data as string;
        } catch(err){
            throw new Exception(`Unable to delete gallery for id ${id}`, err);
        }
    }

    /**
     * One media item by its `mediaID`.
     */
    async getAssetByID(mediaID: number, guid: string){
        try{
          let apiPath = `asset/${mediaID}`;
          const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

          return resp.data as Media;
        } catch(err){
            throw new Exception(`Unable to retrieve asset for mediaID ${mediaID}`, err);
        }
    }

    /**
     * One media item by its URL (origin or edge). 404 when no file has that URL.
     */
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
     * Where the bytes go: when the Management API offers an upload URL for the instance (`media/upload-url`), straight
     * to the instance's Azure storage (one request, or blocks above 64 MB), then a `complete` call creates the media
     * item. Otherwise through the API's `asset/upload` (multipart). The API is asked once per instance; a 404, 405,
     * 501 or 503 means "not offered" and the file goes by `asset/upload`. `options.direct = false` always uses
     * `asset/upload`, and so does `options.assetGuid` (the direct route doesn't take one yet). The result's `route`
     * says which was used. Transient failures (no answer, 429, 502, 503, 504) are sent again up to
     * `options.retries` times (default 2), waiting 1 s, then 2 s, and so on. A 4xx is thrown at once with the
     * API's message.
     */
    async uploadFile(guid: string, file: UploadInput, options: UploadFileOptions = {}): Promise<UploadedFile> {
        const prepared = await prepareUpload(file, options.fileName, options.contentType);
        if (prepared.size === 0) throw new Exception(`Unable to upload ${prepared.fileName}: the file is empty.`);

        // The route is picked here, per instance, so the call's shape never depends on it (feature detection:
        // system-overview plans/media-direct-upload.md, PROD-3578).
        if (options.direct !== false && !options.assetGuid && !this.directUnavailable(guid)) {
            const offer = await this.requestUploadUrl(guid, prepared, options);
            if (offer) return await this.uploadDirect(guid, prepared, options, offer);
        }
        return await this.uploadMultipart(guid, prepared, options);
    }

    private _noDirect = new Map<string, number>();

    private directUnavailable(guid: string): boolean {
        const until = this._noDirect.get(guid);
        if (until === undefined) return false;
        if (Date.now() > until) { this._noDirect.delete(guid); return false; }
        return true;
    }

    /** Asks the API for an upload URL. Null when it doesn't offer one for this instance. */
    private async requestUploadUrl(guid: string, prepared: PreparedUpload, options: UploadFileOptions): Promise<UploadUrlOffer | null> {
        const body: any = {
            fileName: prepared.fileName,
            folder: normalizeFolder(options.folder),
            contentType: prepared.contentType,
            size: prepared.size,
        };
        if (options.galleryID != null && options.galleryID > 0) body.groupingID = options.galleryID;
        if (options.focalX != null) body.focalX = String(options.focalX);
        if (options.focalY != null) body.focalY = String(options.focalY);
        try {
            const resp = await this._clientInstance.executePost("media/upload-url", guid, this._options.token, body);
            const offer = resp.data as UploadUrlOffer | null;
            if (!offer || typeof offer.uploadUrl !== "string" || typeof offer.uploadId !== "string") {
                this._noDirect.set(guid, Date.now() + 10 * 60 * 1000);
                return null;
            }
            return offer;
        } catch (err: any) {
            const status = err?.response?.status;
            if (status === 404 || status === 405 || status === 501 || status === 503) {
                this._noDirect.set(guid, Date.now() + 10 * 60 * 1000);
                return null;
            }
            throw new Exception(`Unable to upload ${prepared.fileName} (${prepared.size} bytes) to ${normalizeFolder(options.folder)}.`, err as Error);
        }
    }

    /** `uploadFile` straight to the instance's storage through the offered URL, then `complete`. */
    private async uploadDirect(guid: string, prepared: PreparedUpload, options: UploadFileOptions, offer: UploadUrlOffer): Promise<UploadedFile> {
        const started = Date.now();
        try {
            await putToStorage(offer, prepared.blob, {
                retries: Math.max(0, options.retries ?? 2),
                blockSize: options.blockSizeBytes ?? DIRECT_BLOCK_SIZE,
                blockThreshold: options.blockThresholdBytes ?? DIRECT_BLOCK_THRESHOLD,
                onBytes: options.onProgress ? (loaded) => options.onProgress!({ loaded, total: prepared.size, attempt: 0 }) : undefined,
            });
        } catch (err: any) {
            throw new Exception(`Unable to upload ${prepared.fileName} (${prepared.size} bytes) to ${normalizeFolder(options.folder)}. ${err?.message ?? ""}`.trim());
        }
        try {
            const resp = await this._clientInstance.executePost(`media/upload-url/${encodeURIComponent(offer.uploadId)}/complete`, guid, this._options.token, null);
            const media = resp.data as Media | null;
            if (!media) throw new Exception(`Unable to upload ${prepared.fileName}: the API returned no media item.`);
            return { ...media, uploadedBytes: prepared.size, contentTypeSent: prepared.contentType, attempts: 1, durationMs: Date.now() - started, route: "direct" };
        } catch (err) {
            if (err instanceof Exception) throw err;
            throw new Exception(`Unable to finish the upload of ${prepared.fileName}.`, err as Error);
        }
    }

    /** `uploadFile` through `asset/upload` (multipart through the API host). */
    private async uploadMultipart(guid: string, prepared: PreparedUpload, options: UploadFileOptions): Promise<UploadedFile> {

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
                return { ...media, uploadedBytes: prepared.size, contentTypeSent: prepared.contentType, attempts: attempt + 1, durationMs: Date.now() - started, route: "multipart" };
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

    /**
     * Creates a media folder (`originKey` is its path, e.g. `images/heroes`) and returns it.
     */
    async createFolder(originKey: string, guid: string){
        try{
            let apiPath = `asset/folder?originKey=${originKey}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            return resp.data as Media;
        } catch(err){
            throw new Exception('Unable to create folder.', err);
        }
    }

    /**
     * Deletes a media folder by its path (`originKey`) or its `mediaID`.
     */
    async deleteFolder(originKey: string, guid: string, mediaID: number = 0){
        try{
            let apiPath = `asset/folder/delete?originKey=${originKey}&mediaID=${mediaID}`;
            await this._clientInstance.executePost(apiPath, guid, this._options.token, null);
        } catch(err){
            throw new Exception('Unable to delete folder.', err);
        }
    }

    /**
     * Renames a media folder.
     */
    async renameFolder(folderName: string, newFolderName: string, guid: string, mediaID: number = 0){
        try{
            let apiPath = `asset/folder/rename?folderName=${folderName}&newFolderName=${newFolderName}&mediaID=${mediaID}`;
            await this._clientInstance.executePost(apiPath, guid, this._options.token, null);
        } catch(err){
            throw new Exception('Unable to rename folder.', err);
        }
    }

    /**
     * Every media item, a page at a time (`pageSize`, default 100, at most 250), for `for await`. Stops after the
     * last page.
     */
    async *iterateMedia(guid: string, options: { pageSize?: number } = {}): AsyncGenerator<Media> {
        const take = Math.min(Math.max(options.pageSize ?? 100, 1), 250);
        for (let offset = 0; ; offset += take) {
            const page = await this.getMediaList(take, offset, guid);
            const items = (page?.assetMedias ?? []).filter((m): m is Media => !!m);
            for (const item of items) yield item;
            const total = page?.totalCount ?? 0;
            if ((page?.assetMedias ?? []).length < take || offset + take >= total) return;
        }
    }
}

/** A media folder as `asset/upload` takes it: no leading or trailing slash; the root is "/". */
export function normalizeFolder(folder?: string | null): string {
    const trimmed = (folder ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    return trimmed === "" ? "/" : trimmed;
}
