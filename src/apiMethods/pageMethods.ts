import { Options } from "../models/options";
import { ClientInstance } from "./clientInstance";
import { PageItem, PageVariantUpsertBody, PageVariantChangeResult } from "../models/pageItem";
import { Sitemap } from "../models/sitemap";
import { BatchMethods } from "./batchMethods";
import { Exception } from "../models/exception";
import { commentsQuery } from "../util/queryString";
import { BatchFailedException } from "../models/batchFailedException";
import { PageModel } from "../models/pageModel";
import { ContentSectionDefinition } from "../models/contentSectionDefinition";
import { PageHistoryResponse } from "../models/pageHistory";
import { ItemComments } from "../models/itemComments";
import { WorkflowOperationType } from "../enums/workflowOperationType";
import { PageMoveResult } from "../models/pageMoveResult";
import { buildQueryString } from "../util/queryString";

export class PageMethods {
    _options!: Options;
    _clientInstance!: ClientInstance;
    _batchMethods: BatchMethods;

    constructor(options: Options) {
        this._options = options;
        this._clientInstance = new ClientInstance(this._options);
        this._batchMethods = new BatchMethods(this._options);
    }

    /**
     * The sitemap of a locale: every channel's page tree.
     */
    async getSitemap(guid: string, locale: string) {
        try {
            let apiPath = `${locale}/sitemap`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as Sitemap[];
        } catch (err) {
            throw new Exception(`Unable to retrieve sitemap.`, err);
        }
    }

    /**
     * The page models (templates) of a locale, with their zones when `includeModuleZones`.
     */
    async getPageTemplates(guid: string, locale: string, includeModuleZones: boolean, searchFilter: string = null) {
        try {
            if (!searchFilter) searchFilter = '';
            let apiPath = `${locale}/page/templates?includeModuleZones=${includeModuleZones}&searchFilter=${searchFilter}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as PageModel[];
        } catch (err) {
            throw new Exception(`Unable to retrieve Page Templates.`, err);
        }
    }

    /**
     * One page model by its ID.
     */
    async getPageTemplate(guid: string, locale: string, pageTemplateId: number) {
        try {
            let apiPath = `${locale}/page/template/${pageTemplateId}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as PageModel;
        } catch (err) {
            throw new Exception(`Unable to retrieve Page Template.`, err);
        }
    }

    /**
     * One page model by its name. Same as `getPageTemplateByName`, kept from 2.x.
     * @deprecated Use `getPageTemplateByName`, the same call with a clearer name.
     */
    async getPageTemplateName(guid: string, locale: string, templateName: string) {
        try {
            let apiPath = `${locale}/page/template/${templateName}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as PageModel;
        } catch (err) {
            throw new Exception(`Unable to retrieve Page Template.`, err);
        }
    }

    /**
     * Deletes a page model. Refused when pages use it.
     */
    async deletePageTemplate(guid: string, locale: string, pageTemplateId: number) {
        try {
            let apiPath = `${locale}/page/template/${pageTemplateId}`;

            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);

            return resp.data as string;
        } catch (err) {
            throw new Exception(`Unable to delete Page Template.`, err);
        }
    }

    /**
     * The zones (content sections) of one page model.
     */
    async getPageItemTemplates(guid: string, locale: string, id: number) {
        try {
            let apiPath = `${locale}/page/template/items/${id}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ContentSectionDefinition[];
        } catch (err) {
            throw new Exception(`Unable to retrieve Page Template Items.`, err);
        }
    }

    /**
     * Creates or saves a page model and returns it.
     */
    async savePageTemplate(guid: string, locale: string, pageModel: PageModel) {
        try {
            let apiPath = `${locale}/page/template`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, pageModel);

            return resp.data as PageModel;
        } catch (err) {
            throw new Exception(`Unable to save Page Template.`, err);
        }
    }

    /**
     * One page in a locale: its zones, SEO, GEO, `properties` (with `guid` on the new data model) and `variants`
     * when it has any.
     */
    async getPage(pageID: number, guid: string, locale: string) {
        try {
            let apiPath = `${locale}/page/${pageID}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as PageItem;
        } catch (err) {
            throw new Exception(`Unable to retrieve page for id ${pageID}.`, err);
        }
    }

    /**
     * Publishes a page in a locale (on the new data model its variants go with it). Waits until the batch is
     * processed and returns the page IDs, or with `returnBatchId` returns `[batchID]` at once. `comments` is stored
     * on the batch.
     */
    async publishPage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}/publish${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to publish the page for id: ${pageID}`, err);
        }
    }

    /**
     * Unpublishes a page in a locale. Waits until the batch is processed and returns the page IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     * @deprecated Use `unpublishPage`, the same call with a clearer name.
     */
    async unPublishPage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}/unpublish${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to un-publish the page for id: ${pageID}`, err);
        }
    }

    /**
     * Perform a batch workflow operation on multiple pages.
     * Supports Publish, Unpublish, Approve, Decline, and RequestApproval operations.
     * @param pageIDs Array of page IDs to process
     * @param guid The GUID of the user making the request
     * @param locale The locale of the pages
     * @param operation The workflow operation type (Publish, Unpublish, Approve, Decline, RequestApproval)
     * @param returnBatchId Whether to return the batch ID immediately
     * @returns The IDs of the processed pages
     */
    async batchWorkflowPages(pageIDs: number[], guid: string, locale: string, operation: WorkflowOperationType, returnBatchId: boolean = false): Promise<number[]> {
        try {
            // Convert pageIDs array to comma-separated string for query parameter
            const pageIDsParam = pageIDs.join(',');
            // Convert enum to string name for API
            const operationName = WorkflowOperationType[operation];
            let apiPath = `${locale}/page/batch-workflow?pageIDs=${pageIDsParam}&operation=${operationName}`;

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
            
            let processedPageIDs: number[] = [];

            batch.items.forEach(element => processedPageIDs.push(element.itemID));
            return processedPageIDs;
        } catch (err) {
            throw new Exception(`Unable to batch ${WorkflowOperationType[operation].toLowerCase()} pages.`, err);
        }
    }

    /**
     * Requests approval for a page (workflow). Waits until the batch is processed and returns the page IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     * @deprecated Use `requestPageApproval`, the same call with a clearer name.
     */
    async pageRequestApproval(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}/request-approval${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to request approval the page for id: ${pageID}`, err);
        }
    }

    /**
     * Approves a page (workflow). Waits until the batch is processed and returns the page IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async approvePage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}/approve${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to approve the page for id: ${pageID}`, err);
        }
    }

    /**
     * Declines a page (workflow). Waits until the batch is processed and returns the page IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async declinePage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}/decline${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to decline the page for id: ${pageID}`, err);
        }
    }

    /**
     * Deletes a page in a locale. Waits until the batch is processed and returns the page IDs, or with
     * `returnBatchId` returns `[batchID]` at once. `comments` is stored on the batch.
     */
    async deletePage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page/${pageID}${commentsQuery(comments)}`;
            const resp = await this._clientInstance.executeDelete(apiPath, guid, this._options.token);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];

            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to delete the page for id: ${pageID}`, err);
        }
    }

    /**
     * Save a new page or update an existing page. **A `variants` array REPLACES the page's whole variant set:** a variant
     * you leave out is deleted. To add a variant or change one variant's title, SEO or components, use `upsertPageVariant`.
     * @param pageItem The PageItem to save
     * @param guid The GUID of the user making the request
     * @param locale The locale of the page
     * @param parentPageID The ID of the parent page
     * @param placeBeforePageItemID The ID of the page item to place this page before
     * @param returnBatchId Whether to return the batch ID immediately
     * @param pageIDInOtherLocale The ID of the page in the other locale if you need to link it up.
     * @param otherLocale The other locale to link the page to.
     * @param linkExistingComponents Whether to link existing components to the page. If not set, the page save will create new components for each content zone.
     * @returns The IDs of the created or updated pages
     */
    async savePage(pageItem: PageItem, guid: string, locale: string, parentPageID: number = -1, placeBeforePageItemID: number = -1, returnBatchId: boolean = false, pageIDInOtherLocale: number = -1, otherLocale: string = null, linkExistingComponents: boolean = false): Promise<number[]> {
        try {
            let apiPath = `${locale}/page?parentPageID=${parentPageID}&placeBeforePageItemID=${placeBeforePageItemID}`;
            if (pageIDInOtherLocale > -1 && otherLocale) {
                // If we have the other locale and the pageID in that locale, we need to link it up.
                apiPath += `&pageIDInOtherLocale=${pageIDInOtherLocale}&otherLocale=${otherLocale}`;
            }

            // if not set, the page save will create new components for each content zone.
            if (linkExistingComponents) {
                apiPath += `&linkExistingComponents=true`;
            }

            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, pageItem);

            let batchID = resp.data as number;

            // If user wants batchID immediately, return it for custom polling
            if (returnBatchId) {
                return [batchID];
            }

            // Default behavior: wait for completion and return IDs
            var batch = await this._batchMethods.Retry(async () => await this._batchMethods.getBatch(batchID, guid));
            BatchFailedException.throwIfFailed(batch);
            let pageIDs: number[] = [];
            batch.items.forEach(element => pageIDs.push(element.itemID));
            return pageIDs;
        } catch (err) {
            throw new Exception(`Unable to save page.`, err);
        }
    }

    /**
     * Move a page to a new place in its sitemap: under a parent page, before one of that parent's pages.
     *
     * The same move as dragging the page in the page tree. Pass -1 (the default) as `parentPageID` to
     * move the page to the root of its sitemap, and as `placeBeforePageID` to place it last. The page to
     * place before must already be under the new parent. A page moves within its own sitemap only.
     *
     * The move creates a new version of the page and puts it in staging in every locale, since a page's
     * place is shared by all locales; publish the page for the live sitemap to show it. When the page is
     * already directly before that page (or already last) under that parent, nothing changes and `moved`
     * is false, so it's safe to call for every page you want in a given order.
     *
     * Makes one request and doesn't wait on a batch. Throws `Exception` with `statusCode` 404 when the
     * page, the parent or the page to place before isn't found, and 400 when the move isn't allowed
     * (under itself or one of its own pages, a page to place before that is under another parent, or
     * another page with the same name or a dynamic page already at that level).
     */
    async movePage(pageID: number, guid: string, locale: string, parentPageID: number = -1, placeBeforePageID: number = -1): Promise<PageMoveResult> {
        try {
            const queryParams = buildQueryString({ parentPageID, placeBeforePageID });
            let apiPath = `${locale}/page/${pageID}/move${queryParams}`;
            const resp = await this._clientInstance.executePost(apiPath, guid, this._options.token, null);

            return resp.data as PageMoveResult;
        } catch (err) {
            throw new Exception(`Unable to move pageID: ${pageID}`, err);
        }
    }

    /**
     * Adds or changes ONE variant of a page, as a new draft version. The page's other variants, and their order, are not
     * touched. Prefer this to `savePage` whenever you add a variant or change a variant's title, SEO or components:
     * `savePage` replaces the whole variant set, so a variant you leave out is deleted.
     *
     * - `key` with no variant makes one, starting from `body.copyOf` (Control by default), then applies the body.
     * - `key` with a variant changes only what the body supplies: `title`, `description`, each SEO value in `seo`, and
     *   `zones` (which replaces that variant's zones, and no other variant's). `body.copyOf` is refused (400) for a
     *   variant that already exists.
     *
     * Draft only: it never publishes. The save goes through the page save, so its rules apply (a dynamic page refuses
     * variants, Component placements, at most 10 variants, the personalization entitlement). The API waits for the save
     * to finish, so this returns the saved variant, the page's new `versionID` and a `diff` (`created`,
     * `changedFields`: `title`, `description`, `seo.*`, `zones.{zone}`). Needs an instance on the new data model.
     * `Exception` with `statusCode` 404 for an unknown page, 400 for what the page save refuses.
     */
    async upsertPageVariant(pageID: number, key: string, body: PageVariantUpsertBody, guid: string, locale: string): Promise<PageVariantChangeResult> {
        try {
            const resp = await this._clientInstance.executeV2Put(`${locale}/page/${pageID}/variants/${encodeURIComponent(key)}`, guid, this._options.token, body ?? {});
            return resp.data as PageVariantChangeResult;
        } catch (err) {
            throw new Exception(`Unable to save variant ${key} of pageID: ${pageID}`, err);
        }
    }

    /**
     * Removes ONE variant of a page, as a new draft version. The other variants and their order stay as they are, and the
     * removed variant's id is never reused. Returns the removed variant, the page's new `versionID` and a `diff` with
     * `removed: true`. `Exception` with `statusCode` 404 for an unknown page or a key the page has no variant for.
     */
    async removePageVariant(pageID: number, key: string, guid: string, locale: string): Promise<PageVariantChangeResult> {
        try {
            const resp = await this._clientInstance.executeV2Delete(`${locale}/page/${pageID}/variants/${encodeURIComponent(key)}`, guid, this._options.token);
            return resp.data as PageVariantChangeResult;
        } catch (err) {
            throw new Exception(`Unable to remove variant ${key} of pageID: ${pageID}`, err);
        }
    }

    /**
     * A page's versions in a locale, newest first. Note the argument order: locale, guid, pageID (kept from 2.x).
     */
    async getPageHistory(locale: string, guid: string, pageID: number, take: number = 50, skip: number = 0) {
        try {
            let apiPath = `${locale}/page/${pageID}/history?take=${take}&skip=${skip}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as PageHistoryResponse;
        } catch (err) {
            throw new Exception(`Unable to retrieve history for pageID: ${pageID}`, err)
        }
    }

    /**
     * A page's comments in a locale. Note the argument order: locale, guid, pageID (kept from 2.x).
     */
    async getPageComments(locale: string, guid: string, pageID: number, take: number = 50, skip: number = 0) {
        try {
            let apiPath = `${locale}/page/${pageID}/comments?take=${take}&skip=${skip}`;
            const resp = await this._clientInstance.executeGet(apiPath, guid, this._options.token);

            return resp.data as ItemComments;
        } catch (err) {
            throw new Exception(`Unable to retrieve comments for pageID: ${pageID}`, err)
        }
    }

    /** Unpublishes a page in a locale. Waits as `publishPage` does. */
    async unpublishPage(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        return this.unPublishPage(pageID, guid, locale, comments, returnBatchId);
    }

    /** Requests approval for a page (workflow). Waits as `publishPage` does. */
    async requestPageApproval(pageID: number, guid: string, locale: string, comments: string = null, returnBatchId: boolean = false): Promise<number[]> {
        return this.pageRequestApproval(pageID, guid, locale, comments, returnBatchId);
    }

    /** One page model by its name. */
    async getPageTemplateByName(guid: string, locale: string, templateName: string) {
        return this.getPageTemplateName(guid, locale, templateName);
    }
}
