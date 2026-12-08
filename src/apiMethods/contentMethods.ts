import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { ContentItem, ContentList, ItemVariantUpsertBody, ItemVariantChangeResult } from "../models/contentItem";
import { ListItemOrderResult } from "../models/listItemOrderResult";
import { BatchMethods } from "./batchMethods";
import { Exception } from "../models/exception";
import { commentsQuery } from "../util/queryString";
import { BatchFailedException } from "../models/batchFailedException";
import { ContentListFilterModel } from "../models/contentListFilterModel";
import { ContentItemHistory } from "../models/contentItemHistory";
import { ItemComments } from "../models/itemComments";
import { ListParams } from "../models/listParams";
import { buildQueryString } from "../util/queryString";
import { WorkflowOperationType } from "../enums/workflowOperationType";

export class ContentMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;
    _batchMethods: BatchMethods;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
        this._batchMethods = new BatchMethods(this._options);
    }

    /**
     * One content item in a locale: its `fields`, `properties` (with `guid` on the new data model), SEO and GEO, and
     * its `variants` where it can have them.
     */
    async getContentItem(contentID: number, guid: string, locale: string) {
        try {
            let apiPath = `${locale}/item/${contentID}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ContentItem;
        } catch (err) {
            throw new Exception(`Unable to retrieve the content for id: ${contentID}`, err);
        }
    }

    /**
     * Publishes a content item in a locale (on the new data model its variants go with it). Waits until the batch is
     * processed and returns the content IDs, or with `returnBatchId` returns `[batchID]` at once. `comments` is
     * stored on the batch.
     */
    async publishContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}/publish${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to publish the content for id: ${contentID}`, err);
        }
    }

    /**
     * Unpublishes a content item in a locale. Waits until the batch is processed and returns the content IDs, or
     * with `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     * @deprecated Use `unpublishContent`, the same call with a clearer name.
     */
    async unPublishContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}/unpublish${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to un-publish the content for id: ${contentID}`, err);
        }
    }

    /**
     * Perform a batch workflow operation on multiple content items.
     * Supports Publish, Unpublish, Approve, Decline, and RequestApproval operations.
     * @param contentIDs Array of content IDs to process
     * @param guid The GUID of the user making the request
     * @param locale The locale of the content items
     * @param operation The workflow operation type (Publish, Unpublish, Approve, Decline, RequestApproval)
     * @param returnBatchId Whether to return the batch ID immediately
     * @returns The IDs of the processed content items
     */
    async batchWorkflowContent(contentIDs: number[], guid: string, locale: string, operation: WorkflowOperationType, returnBatchId: boolean = false): Promise<number[]> {
        try {
            // Convert contentIDs array to comma-separated string for query parameter
            const contentIDsParam = contentIDs.join(',');
            // Convert enum to string name for API
            const operationName = WorkflowOperationType[operation];
            let apiPath = `${locale}/item/batch-workflow?contentIDs=${contentIDsParam}&operation=${operationName}`;

            // Send empty body since IDs are in query string
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);

            let processedContentIDs: number[] = [];

            batch.items.forEach(element => processedContentIDs.push(element.itemID));
            return processedContentIDs;
        } catch (err) {
            throw new Exception(`Unable to batch ${WorkflowOperationType[operation].toLowerCase()} content items.`, err);
        }
    }

    /**
     * Requests approval for a content item (workflow). Waits until the batch is processed and returns the content
     * IDs, or with `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     * @deprecated Use `requestContentApproval`, the same call with a clearer name.
     */
    async contentRequestApproval(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}/request-approval${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to request approval the content for id: ${contentID}`, err);
        }
    }

    /**
     * Approves a content item (workflow). Waits until the batch is processed and returns the content IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async approveContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}/approve${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to approve the content for id: ${contentID}`, err);
        }
    }

    /**
     * Declines a content item (workflow). Waits until the batch is processed and returns the content IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async declineContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}/decline${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to decline the content for id: ${contentID}`, err);
        }
    }

    /**
     * Deletes a content item in a locale. Waits until the batch is processed and returns the content IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async deleteContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/${contentID}${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception(`Unable to delete the content for id: ${contentID}`, err);
        }
    }

    /**
     * Creates (`contentID` -1) or saves a content item. Leave `variants` out to keep what is stored; see
     * `ContentItem.variants` for the rules. **A `variants` array REPLACES the whole variant set:** a variant you leave
     * out is deleted, and the fields you leave out of a variant are emptied. To add a variant or change one variant's
     * text, use `upsertItemVariant`. Waits until the batch is processed and returns the item's ID, or with
     * `returnBatchId` returns `[batchID]` at once.
     */
    async saveContentItem(contentItem: ContentItem, guid: string, locale: string, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, contentItem);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];
            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception('Unable to create content.', err);
        }
    }

    /**
     * Adds or changes ONE variant of an item or Component, as a new draft version. The item's other variants, and their
     * order, are not touched. Prefer this to `saveContentItem` whenever you add a variant or change a variant's text:
     * `saveContentItem` replaces the whole variant set, so a variant you leave out is deleted and a variant's fields you
     * leave out are emptied.
     *
     * - `key` with no variant makes one, starting from `body.copyOf` (Control by default: Control's fields and its own
     *   deep copy of every nested list), then applies `body.fields`.
     * - `key` with a variant changes only the fields in `body.fields` (and `description`); every other field stays.
     *   `body.copyOf` is refused (400) for a variant that already exists.
     *
     * Draft only: it never publishes, and the item's published version doesn't move. The save goes through the item
     * save, so its rules apply (at most 10 variants, ids never reused, a dynamic page's URL fields stay Control's, no
     * variants on a nested item). The API waits for the save to finish, so this returns the saved variant, the item's new
     * `versionID` and a `diff` (`created`, `changedFields` with each field's before and after).
     *
     * Needs an instance on the new data model. `Exception` with `statusCode` 404 for an unknown item, 400 for an
     * unknown field name, a nested-list or gallery field, or a model that doesn't allow variants.
     */
    async upsertItemVariant(contentID: number, key: string, body: ItemVariantUpsertBody, guid: string, locale: string): Promise<ItemVariantChangeResult> {
        try {
            const resp = await this._clientInstance.executeV2Put(`${locale}/item/${contentID}/variants/${encodeURIComponent(key)}`, guid, this._options.token, body ?? {});
            return resp.data as ItemVariantChangeResult;
        } catch (err) {
            throw new Exception(`Unable to save variant ${key} of content id: ${contentID}`, err);
        }
    }

    /**
     * Removes ONE variant of an item or Component, as a new draft version. The other variants and their order stay as
     * they are; the removed variant's id is never reused, and its own nested lists have their items deleted. Returns the
     * removed variant, the item's new `versionID` and a `diff` with `removed: true`. `Exception` with `statusCode` 404
     * for an unknown item or a key the item has no variant for.
     */
    async removeItemVariant(contentID: number, key: string, guid: string, locale: string): Promise<ItemVariantChangeResult> {
        try {
            const resp = await this._clientInstance.executeV2Delete(`${locale}/item/${contentID}/variants/${encodeURIComponent(key)}`, guid, this._options.token);
            return resp.data as ItemVariantChangeResult;
        } catch (err) {
            throw new Exception(`Unable to remove variant ${key} of content id: ${contentID}`, err);
        }
    }

    /**
     * Creates or saves several content items in one batch. Waits as `saveContentItem` does and returns their IDs.
     */
    async saveContentItems(contentItems: ContentItem[], guid: string, locale: string, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/item/multi`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, contentItems);

            let batchID = resp.data as number;
            
            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let contentIDs: number[] = [];

            batch.items.forEach(element => contentIDs.push(element.itemID));
            return contentIDs;
        } catch (err) {
            throw new Exception('Unable to create contents.', err);
        }
    }

    /**
     * One page of a content list's items, by its reference name, through the API's GET list route. Prefer
     * `getContentList` (POST), which also takes a filter object and `showDeleted`.
     */
    async getContentItems(referenceName: string, guid: string, locale: string, listParams: ListParams) {
        try {
            const queryParams = buildQueryString({
                filter: listParams.filter,
                fields: listParams.fields,
                sortDirection: listParams.sortDirection,
                sortField: listParams.sortField,
                take: listParams.take,
                skip: listParams.skip
            });
            
            let apiPath = `${locale}/list/${referenceName}${queryParams}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ContentList;
        } catch (err) {
            throw new Exception(`Unable retrieve the content details for reference name: ${referenceName}`, err);
        }
    }

    /**
     * One page of a content list's items, by its reference name: `listParams` gives take, skip, sort and fields,
     * `filterObject` filters. See `iterateContentList` to walk every page.
     */
    async getContentList(referenceName: string, guid: string, locale: string, listParams: ListParams, filterObject: ContentListFilterModel = null) {
        try {
            const queryParams = buildQueryString({
                fields: listParams.fields,
                sortDirection: listParams.sortDirection,
                sortField: listParams.sortField,
                take: listParams.take,
                skip: listParams.skip,
                showDeleted: listParams.showDeleted
            });
            
            let apiPath = `${locale}/list/${referenceName}${queryParams}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, filterObject)

            return resp.data as ContentList;
        } catch (err) {
            throw new Exception(`Unable retrieve the content details for list with reference name: ${referenceName}`, err);
        }
    }

    /**
     * Put the items of a content list in the given order, for one locale.
     *
     * Pass the content IDs in the order they should appear. Items left out keep their current relative
     * order after the ones listed. The new order applies to the staging and the live list at once:
     * no item gets a new version or changes state, so nothing needs publishing. Order is kept per
     * locale, so call this once for each locale whose order should change.
     *
     * Makes one request and doesn't wait on a batch. Throws `Exception` with `statusCode` 400 when a
     * content ID is given twice, or isn't in the list and `skipUnknownIds` is false (nothing is changed
     * in either case), and 404 when there is no list with that reference name.
     *
     * @param skipUnknownIds Leave out content IDs that aren't in the list and order the rest, instead of
     * failing. They come back in `skippedContentIDs`.
     */
    async setContentListItemOrder(referenceName: string, guid: string, locale: string, contentIDs: number[], skipUnknownIds: boolean = false): Promise<ListItemOrderResult> {
        try {
            const queryParams = buildQueryString({ skipUnknownIds: skipUnknownIds || undefined });
            let apiPath = `${locale}/list/${encodeURIComponent(referenceName)}/item-order${queryParams}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, contentIDs);

            return resp.data as ListItemOrderResult;
        } catch (err) {
            throw new Exception(`Unable to set the item order of list with reference name: ${referenceName}`, err);
        }
    }

    /**
     * A content item's versions in a locale, newest first. Note the argument order: locale, guid, contentID (kept
     * from 2.x).
     */
    async getContentHistory(locale: string, guid: string, contentID: number, take: number = 50, skip: number = 0) {
        try {
            let apiPath = `${locale}/item/${contentID}/history?take=${take}&skip=${skip}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ContentItemHistory;
        } catch (err) {
            throw new Exception(`Unable to retrieve history for contentID: ${contentID}`)
        }
    }

    /**
     * A content item's comments in a locale. Note the argument order: locale, guid, contentID (kept from 2.x).
     */
    async getContentComments(locale: string, guid: string, contentID: number, take: number = 50, skip: number = 0) {
        try {
            let apiPath = `${locale}/item/${contentID}/comments?take=${take}&skip=${skip}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ItemComments;
        } catch (err) {
            throw new Exception(`Unable to retrieve comments for contentID: ${contentID}`)
        }
    }

    /** Unpublishes a content item in a locale. Waits as `publishContent` does. */
    async unpublishContent(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        return this.unPublishContent(contentID, guid, locale, comments, returnBatchId);
    }

    /** Requests approval for a content item (workflow). Waits as `publishContent` does. */
    async requestContentApproval(contentID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        return this.contentRequestApproval(contentID, guid, locale, comments, returnBatchId);
    }

    /**
     * Every item of a content list, a page at a time (`pageSize`, default 100, at most 250), for `for await`:
     *
     *     for await (const item of client.contentMethods.iterateContentList("posts", guid, "en-us")) { ... }
     *
     * Stops after the last page. `filterObject` and the list options are those of `getContentList`.
     */
    async *iterateContentList(referenceName: string, guid: string, locale: string, options: { pageSize?: number; fields?: string; sortField?: string; sortDirection?: string; showDeleted?: boolean; filterObject?: ContentListFilterModel } = {}): AsyncGenerator<ContentItem> {
        const take = Math.min(Math.max(options.pageSize ?? 100, 1), 250);
        for (let skip = 0; ; skip += take) {
            const params = Object.assign(new ListParams(), { take, skip, fields: options.fields ?? '', sortField: options.sortField ?? '', sortDirection: options.sortDirection ?? '', showDeleted: options.showDeleted ?? false });
            const page = await this.getContentList(referenceName, guid, locale, params, options.filterObject ?? null);
            const items = (page?.items ?? []) as ContentItem[];
            for (const item of items) yield item;
            const total = page?.totalCount ?? 0;
            if (items.length < take || skip + items.length >= total) return;
        }
    }
}
