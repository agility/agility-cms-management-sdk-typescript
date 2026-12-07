import { Media } from "./media";

/** Progress of one upload attempt. `total` is the request's size when known, else the file's. */
export interface UploadProgress {
    loaded: number;
    total: number;
    /** 0 for the first attempt, 1 for the first retry, ... */
    attempt: number;
}

export interface UploadFileOptions {
    /** The media folder to put the file in, e.g. "images/heroes". Default: the root. */
    folder?: string;
    /** The file name to give it. Default: from the path or the File. Required for a Buffer, byte array or stream. */
    fileName?: string;
    /** The content type to send. Default: the Blob's, or from the file name's extension. */
    contentType?: string;
    /** Put the file in this gallery (its mediaGroupingID) instead of a folder. */
    galleryID?: number;
    /** The asset's permanent GUID (instances on the new data model), e.g. the source asset's when copying between instances. */
    assetGuid?: string;
    /** Image focal point, 0 to 1. */
    focalX?: number;
    focalY?: number;
    /** Called as bytes are sent. */
    onProgress?: (progress: UploadProgress) => void;
    /** How many times to send again after a transient failure. Default 2. */
    retries?: number;
    /** Give up an attempt after this long. Default: no limit. */
    timeoutMs?: number;
}

/** The created media item, plus what was sent. */
export type UploadedFile = Media & {
    uploadedBytes: number;
    contentTypeSent: string;
    attempts: number;
    durationMs: number;
    /**
     * How the bytes went: `multipart` through the Management API's `asset/upload` (the only route today). A direct
     * route to storage will be added when the API offers one; the call stays the same.
     */
    route: "multipart";
};
