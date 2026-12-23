# Agility CMS & Management API TypeScript SDK

## Table of Contents

- [Which version to use](#which-version-to-use)
- [About the Management API SDK](#about-the-management-api-sdk)
- [Getting Started](#getting-started)
- [Authentication & Setup](./docs/auth.md)
- [API Method Classes](#api-method-classes)
- [Personalization](#personalization)
- [Content usage analytics](#content-usage-analytics)
- [Examples](#examples)
- [TypeScript Interfaces](#typescript-interfaces)
- [Available Enums](#available-enums)

---

## Which version to use

Agility CMS instances are on one of two data models. The SDK's major versions follow the same split as the Fetch SDK (`@agility/content-fetch`):

| Your instances | `@agility/management-sdk` | `@agility/content-fetch` |
|---|---|---|
| Classic data model (every instance today) | **2.x** | 2.x |
| The new data model | **3.x** | 3.x, from 3.1.0 |
| Both | **3.x** (it works on Classic too) | per instance |

**3.x works on Classic instances.** With the default `apiVersion: "auto"`, the client asks the Management API once per instance which data model it is on (`GET /api/v1/instance/{guid}/data-model`), remembers the answer, and then sends Classic instances exactly the v1 requests 2.x sent, and new-data-model instances the same calls on API v3 (there the workflow calls, such as publish and approve, are POST with a JSON body, and the comments of a delete are in the body too; the SDK methods are the same). On an API that doesn't have that endpoint yet, every instance is Classic. The new data model is on API v3: v2 no longer exists (pinning it throws `UnsupportedApiVersionError`), and this version needs a Management API that has v3. Set `apiVersion: "v1"` for no lookup at all, or `"v3"` when you know the instance is on the new data model.

**2.x** gets fixes for Classic-only users on the `release/2.x` branch, published under the npm dist-tag `release-2.x` once 3.x is `latest`. It can't write to an instance on the new data model: the API refuses every v1 write there (409).

What changed in 3.0, and how to move from 2.x: [CHANGELOG.md](./CHANGELOG.md).

```typescript
import * as mgmtApi from "@agility/management-sdk";

const client = new mgmtApi.ApiClient({ token: process.env.AGILITY_PAT, apiVersion: "auto" });

// The same calls on either data model.
const item = await client.contentMethods.getContentItem(42, guid, "en-us");

// Upload a file (Node: a path, Buffer or stream; browser: a File or Blob).
const media = await client.assetMethods.uploadFile(guid, "./hero.jpg", {
    folder: "images/heroes",
    onProgress: ({ loaded, total }) => console.log(`${loaded} / ${total}`),
});
console.log(media.edgeUrl);

// Walk a whole list.
for await (const post of client.contentMethods.iterateContentList("posts", guid, "en-us")) {
    console.log(post.contentID);
}
```

On the new data model, items and pages carry `properties.guid` and, where they can have them, `variants`. Leave `variants` out of a save to keep what is stored; otherwise send the whole set (`keepVariants(item)` gives the saved ones as `{ id, key }`). `identityMethods.lookup` and `identityMethods.adopt` find and set GUIDs.

### Uploads

`assetMethods.uploadFile(guid, file, options)` takes a path (Node), a `File` or `Blob`, a `Buffer` or byte array, or a readable stream. It names the file and picks its content type, streams a path from disk (Node 19.8+), reports progress, and sends the file again after a transient failure (no answer, 429, 502 to 504; `retries`, default 2). When the Management API offers an upload URL for the instance, the bytes go straight to the instance's Azure storage (one request, or 16 MB blocks above 64 MB) and a `complete` call creates the media item, so the file never passes through the API host. When it doesn't, the file goes through the API's `asset/upload` (multipart), so the largest file is what the API host accepts. The API is asked once per instance. `options.direct = false` always uses `asset/upload`; the result's `route` (`direct` or `multipart`) says which was used. The client machine must be able to reach `*.blob.core.windows.net`. The older `upload(formData, ...)` still works and is deprecated.

## About the Management API SDK

- Provides a facility to developers to use the new Agility Management API more effectively.
- Provides methods to perform operations on Assets, Batches, Containers, Content, Models, Pages, URL Redirections, and Users, and to search an instance.
- **Content and Page Creation** - Create individual or multiple content items and pages (which automatically get added to batches).
- **Essential batch workflow operations** - Perform publish, unpublish, approve, decline, and request approval operations on existing batches.
- Ability to generate Content in bulk for a Website.
- **Strongly typed TypeScript interfaces** for all batch operations with comprehensive error handling.

## Getting Started

### Prerequisites
1. Clone the repository agility-cms-management-sdk-typescript.
2. Import the index file to make use of the Options class.
3. You will need valid Agility CMS credentials to authenticate and obtain an access token.

### Authentication
For detailed authentication instructions, including OAuth 2.0 setup, token management, and security best practices, see the **[Authentication & Setup Guide](./docs/auth.md)**.

### Making a Request

#### Simple OAuth Authentication (Recommended)

1. First, initiate the authorization flow by making a GET request to the authorization endpoint:
```javascript
const authUrl = 'https://mgmt.aglty.io/oauth/authorize';

//if you wish to implement offline access using refresh tokens, use this URL (enables refresh tokens)
//const authUrl = 'https://mgmt.aglty.io/oauth/authorize?scope=offline-access '; 

const params = new URLSearchParams({
  response_type: 'code',
  redirect_uri: 'YOUR_REDIRECT_URI',
  state: 'YOUR_STATE',
  scope: 'openid profile email offline_access'
});

// Redirect the user to the authorization URL
window.location.href = `${authUrl}?${params.toString()}`;
```

2. After successful authentication, you'll receive an authorization code at your redirect URI. Use this code to obtain an access token:
```javascript
const response = await fetch('https://mgmt.aglty.io/oauth/token', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/x-www-form-urlencoded'
  },
  body: new URLSearchParams({
    code: 'YOUR_AUTHORIZATION_CODE'
  })
});

const { access_token, refresh_token, expires_in } = await response.json();
```

3. Use the obtained token to initialize the SDK:
```javascript
import * as mgmtApi from "@agility/management-sdk";

// Initialize the Options Class with your authentication token
let options = new mgmtApi.Options();
options.token = access_token; // Use the token obtained from authentication

// Initialize the APIClient Class
let apiClient = new mgmtApi.ApiClient(options);

let guid = "<<Provide the Guid of the Website>>";
let locale = "<<Provide the locale of the Website>>"; // Example: en-us

// Now you can make authenticated requests
var contentItem = await apiClient.contentMethods.getContentItem(22, guid, locale);
console.log(JSON.stringify(contentItem));
```

4. When the access token expires, use the refresh token to obtain a new access token:
```javascript
const response = await fetch('https://mgmt.aglty.io/oauth/refresh', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    refresh_token: 'YOUR_REFRESH_TOKEN'
  })
});

const { access_token, refresh_token, expires_in } = await response.json();
```


#### Manual Token Authentication (For CI/CD)
```typescript
import * as mgmtApi from "@agility/management-sdk";

// Token-based approach for CI/CD and automated environments
const options = new mgmtApi.Options();
options.token = process.env.AGILITY_API_TOKEN;
const apiClient = new mgmtApi.ApiClient(options);

const guid = process.env.AGILITY_GUID;
const locale = "en-us";

const contentItem = await apiClient.contentMethods.getContentItem(22, guid, locale);
console.log('Content retrieved:', contentItem.fields.title);
```

> 💡 **Note**: The new OAuth authentication requires `keytar` for secure token storage. See the [Authentication & Setup Guide](./docs/auth.md) for OAuth setup or [CI/CD & Automated Environments](./docs/cicd.md) for token-based authentication.

## API Method Classes

### File and Media Management
- **[AssetMethods](./docs/asset-methods.md)** - File and media management operations (15 functions)
  - [deleteFile](./docs/asset-methods.md#deletefile), [moveFile](./docs/asset-methods.md#movefile), [getMediaList](./docs/asset-methods.md#getmedialist), [getGalleries](./docs/asset-methods.md#getgalleries), [getGalleryById](./docs/asset-methods.md#getgallerybyid), [getGalleryByName](./docs/asset-methods.md#getgallerybyname), [getDefaultContainer](./docs/asset-methods.md#getdefaultcontainer), [saveGallery](./docs/asset-methods.md#savegallery), [deleteGallery](./docs/asset-methods.md#deletegallery), [getAssetByID](./docs/asset-methods.md#getassetbyid), [getAssetByUrl](./docs/asset-methods.md#getassetbyurl), [upload](./docs/asset-methods.md#upload), [createFolder](./docs/asset-methods.md#createfolder), [deleteFolder](./docs/asset-methods.md#deletefolder), [renameFolder](./docs/asset-methods.md#renamefolder)

### Workflow Operations
- **[BatchMethods](./docs/batch-methods.md)** - Batch workflow operations (7 functions)
  - [getBatch](./docs/batch-methods.md#getbatch), [publishBatch](./docs/batch-methods.md#publishbatch), [unpublishBatch](./docs/batch-methods.md#unpublishbatch), [approveBatch](./docs/batch-methods.md#approvebatch), [declineBatch](./docs/batch-methods.md#declinebatch), [requestApprovalBatch](./docs/batch-methods.md#requestapprovalbatch), [getBatchTypes](./docs/batch-methods.md#getbatchtypes)

### Content Management
- **[ContainerMethods](./docs/container-methods.md)** - Container management operations (8 functions)
  - [getContainerByID](./docs/container-methods.md#getcontainerbyid), [getContainersByModel](./docs/container-methods.md#getcontainersbymodel), [getContainerByReferenceName](./docs/container-methods.md#getcontainerbyreferencename), [getContainerSecurity](./docs/container-methods.md#getcontainersecurity), [getContainerList](./docs/container-methods.md#getcontainerlist), [getNotificationList](./docs/container-methods.md#getnotificationlist), [saveContainer](./docs/container-methods.md#savecontainer), [deleteContainer](./docs/container-methods.md#deletecontainer)

- **[ContentMethods](./docs/content-methods.md)** - Content item operations (14 functions)
  - [getContentItem](./docs/content-methods.md#getcontentitem), [publishContent](./docs/content-methods.md#publishcontent), [unPublishContent](./docs/content-methods.md#unpublishcontent), [batchWorkflowContent](./docs/content-methods.md#batchworkflowcontent), [contentRequestApproval](./docs/content-methods.md#contentrequestapproval), [approveContent](./docs/content-methods.md#approvecontent), [declineContent](./docs/content-methods.md#declinecontent), [deleteContent](./docs/content-methods.md#deletecontent), [saveContentItem](./docs/content-methods.md#savecontentitem), [saveContentItems](./docs/content-methods.md#savecontentitems), [getContentItems](./docs/content-methods.md#getcontentitems), [getContentList](./docs/content-methods.md#getcontentlist), [setContentListItemOrder](./docs/content-methods.md#setcontentlistitemorder), [getContentHistory](./docs/content-methods.md#getcontenthistory), [getContentComments](./docs/content-methods.md#getcontentcomments)

- **[ModelMethods](./docs/model-methods.md)** - Content model operations (9 functions)
  - [getContentModel](./docs/model-methods.md#getcontentmodel), [getModelByReferenceName](./docs/model-methods.md#getmodelbyreferencename), [getContentModules](./docs/model-methods.md#getcontentmodules), [getPageModules](./docs/model-methods.md#getpagemodules), [saveModel](./docs/model-methods.md#savemodel), [deleteModel](./docs/model-methods.md#deletemodel), [getModelAvailability](./docs/model-methods.md#getmodelavailability), [getAllModelAvailability](./docs/model-methods.md#getallmodelavailability), [saveModelAvailability](./docs/model-methods.md#savemodelavailability)

### Page Management
- **[PageMethods](./docs/page-methods.md)** - Page management operations (18 functions)
  - [getPage](./docs/page-methods.md#getpage), [getPageByPath](./docs/page-methods.md#getpagebypath), [getPageHistory](./docs/page-methods.md#getpagehistory), [getPageComments](./docs/page-methods.md#getpagecomments), [getPageList](./docs/page-methods.md#getpagelist), [getPageListByPageTemplateID](./docs/page-methods.md#getpagelistbypagetemplateid), [getPageListByPage](./docs/page-methods.md#getpagelistbypage), [getPageListByPageAndPageTemplateID](./docs/page-methods.md#getpagelistbypageandpagetemplateid), [getPageTree](./docs/page-methods.md#getpagetree), [getPageTemplateList](./docs/page-methods.md#getpagetemplatelist), [getPageSecurity](./docs/page-methods.md#getpagesecurity), [getPageItemTemplateList](./docs/page-methods.md#getpageitemtemplatelist), [getPageContentZones](./docs/page-methods.md#getpagecontentzones), [savePage](./docs/page-methods.md#savepage), [savePageSecurity](./docs/page-methods.md#savepagesecurity), [movePage](./docs/page-methods.md#movepage), [deletePage](./docs/page-methods.md#deletepage), [batchWorkflowPages](./docs/page-methods.md#batchworkflowpages)

### Search
- **[SearchMethods](./docs/search-methods.md)** - Search everything in an instance (1 function)
  - [search](./docs/search-methods.md#search)

### URL Redirections
- **[UrlRedirectionMethods](./docs/url-redirection-methods.md)** - URL redirection operations (1 function)
  - [deleteUrlRedirections](./docs/url-redirection-methods.md#deleteurlredirections)

### User Management
- **[InstanceMethods](./docs/instance-methods.md)** - Instance-level operations (2 functions)
  - [getLocales](./docs/instance-methods.md#getlocales), [getFetchApiStatus](./docs/instance-methods.md#getfetchapistatus)

- **[InstanceUserMethods](./docs/instance-user-methods.md)** - Instance user management (3 functions)
  - [getUsers](./docs/instance-user-methods.md#getusers), [saveUser](./docs/instance-user-methods.md#saveuser), [deleteUser](./docs/instance-user-methods.md#deleteuser)

- **[ServerUserMethods](./docs/server-user-methods.md)** - Server user operations (2 functions)
  - [me](./docs/server-user-methods.md#me), [you](./docs/server-user-methods.md#you)

### Integration
- **[WebhookMethods](./docs/webhook-methods.md)** - Webhook management (4 functions)
  - [getWebhook](./docs/webhook-methods.md#getwebhook), [webhookList](./docs/webhook-methods.md#webhooklist), [saveWebhook](./docs/webhook-methods.md#savewebhook), [deleteWebhook](./docs/webhook-methods.md#deletewebhook)

### Multi-Instance Operations
- **[Multi-Instance Operations](./docs/multi-instance-operations.md)** - Advanced workflows for managing content across multiple instances and locales
  - Configuration-driven content creation across multiple environments
  - Parallel processing and batch operations
  - Performance optimization and error handling
  - Cross-instance synchronization and reporting

### CI/CD & Automation
- **[CI/CD & Automated Environments](./docs/cicd.md)** - Token-based authentication for automated environments
  - CI/CD pipeline examples (GitHub Actions, GitLab CI, Jenkins)
  - Serverless functions (AWS Lambda, Vercel)
  - Environment configuration and security best practices
  - Token management and rotation

## Personalization

`client.personalizationMethods` covers audiences, experiences (personalizations, A/B tests and visibility rules), campaigns and results. It is for instances on the new data model with personalization turned on: the routes exist on API v3 only, so the methods always send v3, and on a Classic instance they throw `NewDataModelRequiredError` before sending anything. Reads need membership of the instance, writes need the Manage permission.

- Experiences: `listExperiences` (filters, search, sort, `skip`/`take`, `typeCounts`), `iterateExperiences`, `getAllExperiences`, `getExperience`, `getExperienceConflicts`, `saveExperience`, `updateExperience` (changes some fields and keeps the rest), `startExperience` (also resumes a paused one), `pauseExperience`, `endExperience`, `promoteExperience`, `deleteExperience`
- Results: `getExperienceResults`, `getExperienceConversionKeys`, `getExperiencesSummary`, `getPageEngagement`, `getItemEngagement`
- Audiences: `listAudiences`, `getAudience`, `saveAudience`, `deleteAudience`
- Campaigns: `listCampaigns`, `getCampaign`, `saveCampaign`, `deleteCampaign`
- Manifest: `getExperiencesManifest`
- One variant at a time (on `contentMethods` and `pageMethods`): `upsertItemVariant`, `removeItemVariant`, `upsertPageVariant`, `removePageVariant`. Each changes one variant as a new draft and returns the saved variant, the new `versionID` and a `diff`; the other variants are not touched. `saveContentItem` and `savePage` replace the whole variant set (a variant left out is deleted), so use these to add a variant or change one variant's text.

Two experiences can't run at once when they could change the same thing on the same page view. Running means active or paused, and variants alone never block. The rules apply per placement: a page experience holds its whole page, an item experience holds the item on every page it is on (or on one page, when it was made on that page), and a visibility experience holds its zone. Drafts can always be saved; only `startExperience` is refused, with a `ConflictError` whose message names the blocking experience. Items in a dynamic page's list can have variants and experiences (their URL field stays on Control); items inside a nested list can't. `getExperienceConflicts` shows what holds a target before you try.

```typescript
import * as mgmtApi from '@agility/management-sdk';

const options = new mgmtApi.Options();
options.token = 'your-access-token';
const client = new mgmtApi.ApiClient(options);
const guid = 'your-instance-guid';
const locale = 'en-us';

// 1. An audience: visitors from Canada.
const audience = await client.personalizationMethods.saveAudience(guid, {
  name: 'Canadian visitors',
  rules: { version: 1, match: 'all', rules: [{ type: 'country', op: 'eq', value: 'CA' }] },
});

// 2. An A/B test on an item. The item's variants are part of the item (its model must allow variants).
const item = await client.contentMethods.getContentItem(contentID, guid, locale);
await client.contentMethods.saveContentItem({
  ...item,
  variants: [...(mgmtApi.keepVariants(item) ?? []), { key: 'b', fields: { ...item.fields, title: 'A new headline' } }],
}, guid, locale);
await client.contentMethods.publishContent(contentID, guid, locale);

const test = await client.personalizationMethods.saveExperience(guid, {
  name: 'Headline test',
  type: 'experiment',
  baselineContentID: contentID,
  controlWeight: 50,
  variants: [{ variantKey: 'b', weight: 50 }],
  conversionKey: 'signup',
});

// 3. Is anything running that would stop it?
const blockers = await client.personalizationMethods.getExperienceConflicts(guid, { baselineContentID: contentID });

// 4. Start it. A ConflictError names the experience that blocks it.
if (blockers.length === 0) {
  try {
    await client.personalizationMethods.startExperience(guid, test.experienceID, locale);
  } catch (err) {
    if (err instanceof mgmtApi.ConflictError) console.log(err.apiMessage);
    else throw err;
  }
}

// 5. Change one thing about it. `updateExperience` keeps every field you don't name (priority, variants, dates);
//    `saveExperience` would reset them. A null clears a field that allows it.
await client.personalizationMethods.updateExperience(guid, test.experienceID, { name: 'Headline test, round 2', description: null });

// 6. Later: the results, per arm.
const results = await client.personalizationMethods.getExperienceResults(guid, test.experienceID);
for (const arm of results.arms) console.log(arm.variantKey, arm.visitors, arm.conversions);
```

Every personalization route is documented on the methods themselves (TSDoc).

## Content usage analytics

`client.analyticsMethods` reads how often the instance's content is requested through the CDN, from the CDN's request logs added up by day (UTC). It is for instances on the new data model: the routes exist on API v3 only, so the methods always send v3, and on a Classic instance they throw `NewDataModelRequiredError` before sending anything. Every method is a read, open to any member of the instance. There is no personalization switch on these routes.

- `getUsageTop(guid, { from, to, locale, type, take })`: the most requested items, pages and lists, most requested first. `type` is `item`, `page` or `list` (left out, all three); `take` is 1 to 100 (the API sends 20 when it is left out).
- `getUsageItem(guid, contentID, { from, to, locale })` and `getUsagePage(guid, pageID, { from, to, locale })`: one item's or page's totals and a row for every day.
- `getUsageSummary(guid, { from, to })`: all the instance's CDN requests, by kind of request, by who asked (human, bot, AI agent, unknown) and by day.

`from` and `to` are days as `YYYY-MM-DD` (UTC), both included. Left out, the window is the last 30 days; it can be 400 days at most. A request is one call to the CDN, so a site that renders on a server counts once for many visitors; these are not page views. The AI numbers count only agents that name themselves in their user agent, so they are a floor. The API keeps a read for five minutes. A bad query is a `BadRequestError` whose message says what to send, and a `503` means the environment has no analytics or it can't be reached right now.

```typescript
const top = await client.analyticsMethods.getUsageTop(guid, { type: 'page', take: 10, from: '2026-12-01', to: '2026-12-07' });
for (const row of top.items) console.log(row.rank, row.title ?? row.key, row.requests, row.cacheHitRatio);

const page = await client.analyticsMethods.getUsagePage(guid, pageID);
console.log(page.totals.requests, page.daily.map((d) => d.requests));

const summary = await client.analyticsMethods.getUsageSummary(guid);
for (const c of summary.byTrafficClass) console.log(c.trafficClass, c.requests, c.share);
```

The results of experiences and the engagement of a page or item are in `client.personalizationMethods` (see above).

## Examples

### Understanding Agility CMS Batch Architecture

Agility CMS uses a simple approach for working with content and batches:

#### Content/Page Creation (Handled by Respective Controllers)
- **contentMethods.saveContentItem()** - Creates a single new content item and adds it to a batch
- **contentMethods.saveContentItems()** - Creates multiple new content items and adds them to a batch  
- **pageMethods.savePage()** - Creates a new page and adds it to a batch
- These methods create the content AND automatically handle batch creation/management

#### Batch Workflow Operations (Handled by Batch Controller)
- **batchMethods.publishBatch()** - Publishes all items in an existing batch
- **batchMethods.unpublishBatch()** - Unpublishes all items in an existing batch
- **batchMethods.approveBatch()** - Approves all items in an existing batch
- **batchMethods.declineBatch()** - Declines all items in an existing batch
- **batchMethods.requestApprovalBatch()** - Requests approval for all items in an existing batch
- **batchMethods.getBatch()** - Retrieves details of an existing batch
- **batchMethods.getBatchTypes()** - Retrieves all batch-related enum types for developer discovery

### Complete Workflow Example

```typescript
import * as mgmtApi from '@agility/management-sdk';

// Authenticate with simple OAuth flow
const client = new mgmtApi.ApiClient();
await client.auth();

const guid = 'your-instance-guid';
const locale = 'en-us';

// Get batch types for dynamic UI and validation
const batchTypes = await client.batchMethods.getBatchTypes(guid);
console.log('Available batch types loaded:', batchTypes);

// Create NEW content items (handled by content controller)
// This automatically creates and manages batches
const newContentBatchID = await client.contentMethods.saveContentItem(locale, {
    properties: {
        referenceName: 'blog-post',
        definitionName: 'BlogPost',
        state: 2
    },
    fields: {
        title: 'My New Blog Post',
        content: 'This is the blog post content...'
    }
});

// Create NEW page (handled by page controller)  
// This automatically creates and manages batches
const newPageBatchID = await client.pageMethods.savePage(locale, {
    name: 'new-product-page',
    title: 'New Product Page',
    menuText: 'New Product',
    pageType: 'static',
    templateName: 'Product Template',
    parentPageID: -1
});

// Retrieve details of an existing batch
const batchDetails = await client.batchMethods.getBatch(newContentBatchID, guid);
console.log('Batch details:', batchDetails);

// Perform workflow operations on existing batches
await client.batchMethods.publishBatch(newContentBatchID, guid);
await client.batchMethods.approveBatch(newPageBatchID, guid);

// Or use immediate return for custom polling
const batchId = await client.batchMethods.publishBatch(newContentBatchID, guid, true);
console.log('Batch submitted for publishing:', batchId);

console.log('All operations completed successfully!');
```

### Batch Workflow Operations

Perform workflow operations (publish, unpublish, approve, decline, request approval) on multiple content items or pages in a single operation using the `WorkflowOperationType` enum:

```typescript
import * as mgmtApi from '@agility/management-sdk';
import { WorkflowOperationType } from '@agility/management-sdk';

const options = new mgmtApi.Options();
options.token = 'your-access-token';
const client = new mgmtApi.ApiClient(options);

const guid = 'your-instance-guid';
const locale = 'en-us';

// Batch publish multiple content items
const contentIDs = [101, 102, 103];
const publishedContentIDs = await client.contentMethods.batchWorkflowContent(
    contentIDs, guid, locale, WorkflowOperationType.Publish
);
console.log('Published content IDs:', publishedContentIDs);

// Batch unpublish multiple content items
const unpublishedContentIDs = await client.contentMethods.batchWorkflowContent(
    contentIDs, guid, locale, WorkflowOperationType.Unpublish
);
console.log('Unpublished content IDs:', unpublishedContentIDs);

// Batch approve multiple content items
const approvedContentIDs = await client.contentMethods.batchWorkflowContent(
    contentIDs, guid, locale, WorkflowOperationType.Approve
);
console.log('Approved content IDs:', approvedContentIDs);

// Batch publish multiple pages
const pageIDs = [201, 202, 203];
const publishedPageIDs = await client.pageMethods.batchWorkflowPages(
    pageIDs, guid, locale, WorkflowOperationType.Publish
);
console.log('Published page IDs:', publishedPageIDs);

// Batch unpublish multiple pages
const unpublishedPageIDs = await client.pageMethods.batchWorkflowPages(
    pageIDs, guid, locale, WorkflowOperationType.Unpublish
);
console.log('Unpublished page IDs:', unpublishedPageIDs);

// Get batch ID immediately for custom polling (optional 5th parameter)
const [batchId] = await client.contentMethods.batchWorkflowContent(
    contentIDs, guid, locale, WorkflowOperationType.Publish, true
);
console.log('Batch submitted, ID:', batchId);
```

### Checking Fetch API Sync Status

After batch operations, you may want to verify that changes have propagated to the Fetch API CDN before using the content on your frontend:

```typescript
import * as mgmtApi from '@agility/management-sdk';

const options = new mgmtApi.Options();
options.token = 'your-access-token';
const client = new mgmtApi.ApiClient(options);

const guid = 'your-instance-guid';

// After a batch publish operation, wait for CDN sync
await client.batchMethods.publishBatch(batchId, guid);

// Wait for sync to complete
await client.instanceMethods.getFetchApiStatus(guid, 'fetch', true);
console.log('Sync complete! Content is now available on the CDN');

// Or just check current status without waiting
const status = await client.instanceMethods.getFetchApiStatus(guid);
console.log('Sync in progress:', status.inProgress);
```

## TypeScript Interfaces

### Batch Response Interfaces

```typescript
interface BatchTypesResponse {
    itemTypes: EnumInfo[];         // Page, ContentItem, ContentList, Tag, ModuleDef
    operationTypes: EnumInfo[];    // All operation types 
    workflowOperations: EnumInfo[]; // Publish, Unpublish, Approve, Decline, RequestApproval
    states: EnumInfo[];            // None, Pending, InProcess, Processed, Deleted
}

interface EnumInfo {
    value: number;      // Numeric enum value
    name: string;       // String name (e.g., "Publish")
    description: string; // Human-readable description
}
```

## Available Enums

### WorkflowOperationType (for batch processing)
> **Note**: In the API documentation (Swagger UI), these operations appear as descriptive dropdown options (Publish, Unpublish, Approve, Decline, RequestApproval) instead of numbers.

- `Publish = 1`
- `Unpublish = 2` 
- `Approve = 3`
- `Decline = 4`
- `RequestApproval = 5`

### BatchItemType
> **Note**: In the API documentation (Swagger UI), these appear as descriptive dropdown options (Page, ContentItem, ContentList, Tag, ModuleDef) instead of numbers.

- `Page = 1`
- `ContentItem = 2`
- `ContentList = 3`
- `Tag = 4`
- `ModuleDef = 5`

### BatchState
> **Note**: In the API documentation (Swagger UI), these appear as descriptive names (None, Pending, InProcess, Processed, Deleted) instead of numbers.

- `None = 0` - Batch created but not submitted for processing
- `Pending = 1` - Batch is pending processing
- `InProcess = 2` - Batch is currently being processed  
- `Processed = 3` - Batch has been processed successfully
- `Deleted = 4` - Batch has been deleted

## Error Handling

Every method throws an `Exception` on failure. Its message names what failed and, when the API answered, its status and message. An error from the API is one of these subclasses, by status: `BadRequestError` (400), `AuthenticationError` (401), `PermissionDeniedError` (403), `NotFoundError` (404), `ConflictError` (409), `RateLimitError` (429), `InternalServerError` (500 and up), or `ConnectionError` (no answer). A method that waits for a batch throws `BatchTimeoutError` (with the batch) when it stops waiting, and `BatchFailedException` when items in the batch failed.

```typescript
import { NotFoundError, ConflictError } from "@agility/management-sdk";

try {
    const item = await client.contentMethods.getContentItem(123, guid, "en-us");
} catch (error) {
    if (error instanceof NotFoundError) { /* no such item */ }
    else if (error instanceof ConflictError) console.error(error.apiMessage);
    else throw error;
}
```

Batch waits: `options.duration` (ms between checks, default 2000) and `options.retryCount` (most checks, default 300). `options.timeoutMs` limits each request; `options.onRequest` is called after every request with its method, URL, API version, status and time, for logging.

## License

MIT

If you have feedback or questions about this starter, please use the [Github Issues](https://github.com/agility/agility-cms-management-sdk-typescript/issues) on this repo, join our [Community Slack Channel](https://join.slack.com/t/agilitycommunity/shared_invite/enQtNzI2NDc3MzU4Njc2LWI2OTNjZTI3ZGY1NWRiNTYzNmEyNmI0MGZlZTRkYzI3NmRjNzkxYmI5YTZjNTg2ZTk4NGUzNjg5NzY3OWViZGI) or create a post on the [Agility Developer Community](https://help.agilitycms.com/hc/en-us/community/topics).
