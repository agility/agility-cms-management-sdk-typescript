/**
 * The client half of a direct upload (PROD-3578): the Management API hands out a short-lived, write-only Azure
 * Blob Storage URL (`POST media/upload-url`), the bytes go straight to it, and `complete` creates the media item.
 * This file is the part that talks to Azure: one Put Blob for a small file, Put Block and Put Block List for a large one.
 *
 * The URL is a secret: it is never put in an error message, a log or the result.
 */

/** Above this many bytes a file is sent in blocks. */
export const DIRECT_BLOCK_THRESHOLD = 64 * 1024 * 1024;
/** The size of one block. */
export const DIRECT_BLOCK_SIZE = 16 * 1024 * 1024;
/** How many blocks are in flight at once. */
export const DIRECT_BLOCK_CONCURRENCY = 4;

/** What `POST media/upload-url` returns. */
export interface UploadUrlOffer {
    uploadId: string;
    uploadUrl: string;
    method: string;
    headers: { [name: string]: string };
    expiresAt: string;
    maxSize: number;
}

export interface DirectPutOptions {
    retries: number;
    blockSize: number;
    blockThreshold: number;
    concurrency?: number;
    onBytes?: (loaded: number) => void;
}

/** The ids of `count` blocks. Azure wants them base64 and all the same length before encoding. */
export function blockIds(count: number): string[] {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
        ids.push(btoa(`blk-${String(i).padStart(8, "0")}`));
    }
    return ids;
}

/** Azure's error code from an error response body, when there is one: `<Code>AuthenticationFailed</Code>`. */
function azureCode(body: string): string | undefined {
    return /<Code>([^<]+)<\/Code>/.exec(body)?.[1];
}

function isTransientStatus(status: number): boolean {
    return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

/** An upload to storage that failed. The message never carries the URL. */
export class DirectUploadError extends Error {
    statusCode?: number;
    azureCode?: string;
    constructor(message: string, statusCode?: number, code?: string) {
        super(message);
        this.name = "DirectUploadError";
        this.statusCode = statusCode;
        this.azureCode = code;
    }
}

async function sendOnce(url: string, headers: { [name: string]: string }, body: Blob | string, what: string, retries: number): Promise<void> {
    for (let attempt = 0; ; attempt++) {
        let status = 0;
        let text = "";
        try {
            const resp = await fetch(url, { method: "PUT", headers, body });
            status = resp.status;
            if (resp.ok) { await resp.arrayBuffer(); return; }
            text = await resp.text().catch(() => "");
        } catch (err: any) {
            // no answer: a dropped connection or a reset. The error can name the host, never the query (the signature).
            if (attempt < retries) { await delay(1000 * (attempt + 1)); continue; }
            throw new DirectUploadError(`${what} failed: no answer from storage (${err?.cause?.code ?? err?.code ?? "network error"}).`);
        }
        if (isTransientStatus(status) && attempt < retries) { await delay(1000 * (attempt + 1)); continue; }
        const code = azureCode(text);
        throw new DirectUploadError(`${what} failed: storage answered HTTP ${status}${code ? ` (${code})` : ""}.`, status, code);
    }
}

function delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Sends the bytes to the offer's URL: one Put Blob, or blocks and a block list above the threshold. Returns the number of blocks (0 for one PUT). */
export async function putToStorage(offer: UploadUrlOffer, blob: Blob, options: DirectPutOptions): Promise<number> {
    const { "x-ms-blob-type": _type, ...extra } = offer.headers ?? {};
    if (blob.size <= options.blockThreshold) {
        await sendOnce(offer.uploadUrl, { "x-ms-blob-type": "BlockBlob", ...(offer.headers ?? {}) }, blob, "Sending the file", options.retries);
        options.onBytes?.(blob.size);
        return 0;
    }

    const count = Math.ceil(blob.size / options.blockSize);
    const ids = blockIds(count);
    const concurrency = Math.max(1, options.concurrency ?? DIRECT_BLOCK_CONCURRENCY);
    let next = 0;
    let loaded = 0;
    const worker = async () => {
        for (;;) {
            const i = next++;
            if (i >= count) return;
            const start = i * options.blockSize;
            const piece = blob.slice(start, Math.min(start + options.blockSize, blob.size));
            const url = `${offer.uploadUrl}&comp=block&blockid=${encodeURIComponent(ids[i])}`;
            await sendOnce(url, {}, piece, `Sending block ${i + 1} of ${count}`, options.retries);
            loaded += piece.size;
            options.onBytes?.(loaded);
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, count) }, worker));

    const list = `<?xml version="1.0" encoding="utf-8"?><BlockList>${ids.map((id) => `<Latest>${id}</Latest>`).join("")}</BlockList>`;
    await sendOnce(`${offer.uploadUrl}&comp=blocklist`, { "Content-Type": "application/xml", ...extra }, list, "Committing the blocks", options.retries);
    return count;
}
