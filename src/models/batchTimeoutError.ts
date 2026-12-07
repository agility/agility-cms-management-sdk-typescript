import { Exception } from "./exception";
import { Batch } from "./batch";

/** A batch was still being processed when the SDK stopped waiting for it. It carries on in the background. */
export class BatchTimeoutError extends Exception {
    static errorName = "BatchTimeoutError";
    /** The batch as it was last read. */
    batch: Batch;

    constructor(message: string, batch: Batch) {
        super(message);
        this.batch = batch;
    }
}
