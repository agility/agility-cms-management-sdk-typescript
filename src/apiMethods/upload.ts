/**
 * Turning what a caller has (a file path, a Buffer, a Blob or File, a byte array or a readable stream) into one Blob
 * with a file name and a content type, for `assetMethods.uploadFile`. Works in Node 18+ and in browsers.
 */

/** Anything `uploadFile` accepts as the file. A string is a file path (Node only). */
export type UploadInput =
    | string
    | Blob
    | ArrayBuffer
    | ArrayBufferView
    | AsyncIterable<any>;

export interface PreparedUpload {
    blob: Blob;
    fileName: string;
    contentType: string;
    size: number;
}

/** Content types by extension, for when the caller gives none and the input doesn't carry one. */
const CONTENT_TYPES: { [ext: string]: string } = {
    avif: "image/avif", bmp: "image/bmp", gif: "image/gif", ico: "image/x-icon", jpeg: "image/jpeg", jpg: "image/jpeg",
    png: "image/png", svg: "image/svg+xml", tif: "image/tiff", tiff: "image/tiff", webp: "image/webp", heic: "image/heic",
    mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm", avi: "video/x-msvideo", mkv: "video/x-matroska",
    mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
    pdf: "application/pdf", zip: "application/zip", json: "application/json", xml: "application/xml",
    csv: "text/csv", txt: "text/plain", md: "text/markdown", css: "text/css", js: "text/javascript", html: "text/html", htm: "text/html",
    doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};

export function contentTypeFor(fileName: string): string {
    const dot = fileName.lastIndexOf(".");
    const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : "";
    return CONTENT_TYPES[ext] ?? "application/octet-stream";
}

export function baseName(path: string): string {
    const parts = path.split(/[\\/]/);
    return parts[parts.length - 1] || path;
}

/** Node's `require`, without letting a browser bundler try to bundle `fs`. */
function nodeRequire(name: string): any {
    // eslint-disable-next-line no-eval
    const req = typeof require === "function" ? require : (0, eval)("require");
    return req(name);
}

function isAsyncIterable(value: any): value is AsyncIterable<any> {
    return value != null && typeof value[Symbol.asyncIterator] === "function";
}

/**
 * One Blob for the input. A path is opened lazily with `fs.openAsBlob` (Node 19.8+), so a large file is streamed from
 * disk, not held in memory; on older Node it is read into memory. A stream is read into memory (its size isn't known
 * up front). A Blob, Buffer or byte array is used as it is.
 */
export async function prepareUpload(input: UploadInput, fileName?: string, contentType?: string): Promise<PreparedUpload> {
    let blob: Blob;
    let name = fileName;

    if (typeof input === "string") {
        const fs = nodeRequire("fs");
        name = name ?? baseName(input);
        const type = contentType ?? contentTypeFor(name);
        if (typeof fs.openAsBlob === "function") {
            blob = await fs.openAsBlob(input, { type });
        } else {
            const data: Uint8Array = await fs.promises.readFile(input);
            blob = new Blob([data as any], { type });
        }
    } else if (typeof Blob !== "undefined" && input instanceof Blob) {
        blob = input;
        name = name ?? ((input as any).name as string | undefined);
    } else if (input instanceof ArrayBuffer || ArrayBuffer.isView(input)) {
        blob = new Blob([input as any]);
    } else if (isAsyncIterable(input)) {
        const chunks: Uint8Array[] = [];
        for await (const chunk of input) {
            chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk);
        }
        blob = new Blob(chunks as any[]);
    } else {
        throw new Error("The file must be a path, a Blob or File, a Buffer or byte array, or a readable stream.");
    }

    if (!name) throw new Error("Give a fileName: the file's name can't be read from this input.");
    const type = contentType || blob.type || contentTypeFor(name);
    if (blob.type !== type) blob = blob.slice(0, blob.size, type);
    return { blob, fileName: name, contentType: type, size: blob.size };
}

/** True for a failure worth sending again: no answer at all, or the host was busy or briefly unavailable. */
export function isTransient(err: any): boolean {
    const status = err?.response?.status;
    if (status === undefined) {
        // No response: a dropped connection, a reset or a timeout. Not a request the SDK refused to build.
        return !!(err?.code || err?.request);
    }
    return status === 429 || status === 502 || status === 503 || status === 504;
}
