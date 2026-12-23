import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { Batch } from "../models/batch";
import { BatchState } from "../enums/batchState.";
import { Exception } from "../models/exception";
import { BatchTimeoutError } from "../models/batchTimeoutError";

/** Default wait between batch checks, ms. */
export const DEFAULT_BATCH_POLL_MS = 2000;
/** Default most batch checks. */
export const DEFAULT_BATCH_POLLS = 300;
import { BatchFailedException } from "../models/batchFailedException";
import { BatchTypesResponse } from "../models/batchTypes";

export class BatchMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
    }

    /**
     * One batch, with its items when `expandItems` (default). Read `batchState` and each item's error to see what
     * happened.
     */
    async getBatch(batchID: number, guid: string, expandItems: boolean = true): Promise<Batch> {
        try {
            let apiPath = `batch/${batchID}?expandItems=${expandItems}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Batch;
        } catch (err) {
            throw new Exception(`Unable to retrieve the batch for id: ${batchID}`, err);
        }
    }

    /**
     * Publishes every item in a batch. Waits until it is processed and returns the batch ID, or returns it at once
     * with `returnBatchId`.
     */
    async publishBatch(batchID: number, guid: string, returnBatchId: boolean = false): Promise<number> {
        try {
            let apiPath = `batch/${batchID}/publish`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let resultBatchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return resultBatchID;
            }

            // Default behavior: wait for completion and return batch ID
            const batch = await this.Retry(async () => await this.getBatch(resultBatchID, guid));
            BatchFailedException.throwIfFailed(batch);
            return resultBatchID;
        } catch (err) {
            throw new Exception(`Unable to publish the batch with id: ${batchID}`, err);
        }
    }

    /**
     * Unpublishes every item in a batch. Waits as `publishBatch` does.
     */
    async unpublishBatch(batchID: number, guid: string, returnBatchId: boolean = false): Promise<number> {
        try {
            let apiPath = `batch/${batchID}/unpublish`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let resultBatchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return resultBatchID;
            }

            // Default behavior: wait for completion and return batch ID
            const batch = await this.Retry(async () => await this.getBatch(resultBatchID, guid));
            BatchFailedException.throwIfFailed(batch);
            return resultBatchID;
        } catch (err) {
            throw new Exception(`Unable to unpublish the batch with id: ${batchID}`, err);
        }
    }

    /**
     * Approves every item in a batch (workflow). Waits as `publishBatch` does.
     */
    async approveBatch(batchID: number, guid: string, returnBatchId: boolean = false): Promise<number> {
        try {
            let apiPath = `batch/${batchID}/approve`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let resultBatchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return resultBatchID;
            }

            // Default behavior: wait for completion and return batch ID
            const batch = await this.Retry(async () => await this.getBatch(resultBatchID, guid));
            BatchFailedException.throwIfFailed(batch);
            return resultBatchID;
        } catch (err) {
            throw new Exception(`Unable to approve the batch with id: ${batchID}`, err);
        }
    }

    /**
     * Declines every item in a batch (workflow). Waits as `publishBatch` does.
     */
    async declineBatch(batchID: number, guid: string, returnBatchId: boolean = false): Promise<number> {
        try {
            let apiPath = `batch/${batchID}/decline`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let resultBatchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return resultBatchID;
            }

            // Default behavior: wait for completion and return batch ID
            const batch = await this.Retry(async () => await this.getBatch(resultBatchID, guid));
            BatchFailedException.throwIfFailed(batch);
            return resultBatchID;
        } catch (err) {
            throw new Exception(`Unable to decline the batch with id: ${batchID}`, err);
        }
    }

    /**
     * Requests approval for every item in a batch (workflow). Waits as `publishBatch` does.
     */
    async requestApprovalBatch(batchID: number, guid: string, returnBatchId: boolean = false): Promise<number> {
        try {
            let apiPath = `batch/${batchID}/request-approval`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let resultBatchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return resultBatchID;
            }

            // Default behavior: wait for completion and return batch ID
            const batch = await this.Retry(async () => await this.getBatch(resultBatchID, guid));
            BatchFailedException.throwIfFailed(batch);
            return resultBatchID;
        } catch (err) {
            throw new Exception(`Unable to request approval for the batch with id: ${batchID}`, err);
        }
    }

    /**
     * Retrieves all batch-related enum types for developer discovery.
     * This method provides all available enum values with their names,
     * enabling dynamic UI population and client-side validation.
     * 
     * @param guid - Current website guid
     * @returns Promise containing all batch enum types
     * 
     * @example
     * ```typescript
     * // Get all batch types for UI population
     * const types = await client.batchMethods.getBatchTypes(guid);
     * 
     * // Create dropdown options for item types
     * const itemTypeOptions = types.itemTypes.map(type => ({
     *   label: type.name,
     *   value: type.value
     * }));
     * 
     * // Validate operation type
     * const isValidOperation = (value: number) => 
     *   types.workflowOperations.some(op => op.value === value);
     * ```
     */
    async getBatchTypes(guid: string): Promise<BatchTypesResponse> {
        try {
            let apiPath = `batch/types`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as BatchTypesResponse;
        } catch (err) {
            throw new Exception(`Unable to retrieve batch types`, err);
        }
    }

    /**
     * Polls a batch (`method` reads it) until it is processed, and returns it. Waits `options.duration` ms between
     * reads (default 2000) and reads at most `options.retryCount` times (default 300, so 10 minutes by default).
     * Throws `BatchTimeoutError` when the batch is still running after that (it carries on in the background; see
     * the Batches page). An error reading the batch is thrown as it is, with the API's status and message.
     */
    async Retry(method: Function) {
        const polls = this._options.retryCount ?? DEFAULT_BATCH_POLLS;
        const duration = this._options.duration ?? DEFAULT_BATCH_POLL_MS;
        if (!(polls > 0))
            throw new Exception('Number of retries has been exhausted.');
        for (let attempt = 1; ; attempt++) {
            const batch = await method() as Batch;
            if (batch.batchState === BatchState.Processed) {
                return batch;
            }
            if (attempt >= polls) {
                throw new BatchTimeoutError(`The batch is still being processed after ${polls} checks, ${Math.round(polls * duration / 1000)} s. It carries on in the background: check the Batches page in the Agility Content Manager app.`, batch);
            }
            await this.delay(duration);
        }
    }

    async delay(ms: number) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}