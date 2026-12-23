# Changelog

All notable changes to `@agility/management-sdk`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

**Major versions follow the Fetch SDK (`@agility/content-fetch`):** 2.x is for instances on the Classic data model, 3.x is for the new data model and also works on Classic. See "Which version to use" in the README.

## [3.0.0-beta.5] - 2026-12-23

Needs a Management API whose v3 workflow routes are POST and whose v3 deletes take their comments in the body. An earlier v3 refuses the workflow calls (405, or 400 for a batch), and an API that has them refuses the workflow calls 3.0.0-beta.4 sends on v3, and its deletes with a comment.

### Breaking changes

- **Workflow calls are POST in v3, and workflow and delete comments are sent in the body (PROD-3519).** *Migration:* nothing if you use the SDK's methods; this matters only to code that calls the HTTP API directly. On v3, publish, unpublish, request approval, approve and decline are a POST with an optional `{ "comments": "..." }` body, and `item/batch-workflow` and `page/batch-workflow` take `contentIDs` or `pageIDs`, `operation` and `comments` in the body. A GET there is a 405. `DELETE item/{contentID}` and `DELETE page/{id}` take the same optional `{ "comments": "..." }` body. Any of those values in the query string is a 400. v1 is unchanged.

### Changed

- On v3 the workflow methods (`publishContent`, `unpublishContent`, `requestContentApproval`, `approveContent`, `declineContent`, `batchWorkflowContent`, the page equivalents and the 2.x names) send a POST with a JSON body, and `deleteContent` and `deletePage` send their comment in the DELETE's JSON body, so comments are no longer in the URL. Their names, parameters and return values are the same. On v1 they send the same requests as before.

### Added

- `batchWorkflowContent` and `batchWorkflowPages` take an optional last argument, `comments`, stored on the batch. It is sent on v3 only: v1 takes no comments on a batch workflow call.

## [3.0.0-beta.4] - 2026-12-22

A beta for trying these out. Needs a Management API that has v3. Entries below this one call these routes v2.

### Breaking changes

- **The routes for instances on the new data model are on API v3 (PROD-3519), and v2 no longer exists.** `apiVersion: "auto"` sends new-data-model instances to `/api/v3/`, as do the personalization, analytics and keyed variant methods. `ManagementApiVersion` is now `"v1" | "v3"`, and `getDataModel` answers `apiVersion: "v3"`. Classic instances are unchanged (v1). *Migration:* nothing with the default `"auto"`; change a pinned `apiVersion: "v2"` to `"v3"`.

### Added

- `UnsupportedApiVersionError`. It is thrown when `apiVersion` is pinned to `"v2"` (by `new ApiClient`), and when the Management API still answers "v2" for an instance's data model, which means the API has no v3 yet. Nothing is sent for the call in either case.

## [3.0.0-beta.3] - 2026-12-08

A beta for trying these out. Needs a Management API with experience revisions (not on the production API yet): against one without them `revision` is `null`, `expectedRevision` and `clientRequestID` are refused with a 400 (`BadRequestError`), and `updateExperience` sends no `expectedRevision`, so it behaves as it did.

### Added

- **Two workers can't overwrite each other's experience edits (PROD-3288).** `Experience` gains `revision`, a token that changes on every write to the experience (a save, a start, a pause, an end, a promote). `ExperienceSaveRequest` gains `expectedRevision` (on a change: the revision you read) and `clientRequestID` (on a create: a retry key).
- `updateExperience` now sends the `revision` it read as `expectedRevision`. If anyone changed the experience between its read and its save, nothing is written and it throws `ConflictError` ("This experience changed since you read it. Read it again and reapply your change."; `err.responseData.currentRevision` is the current revision). To check against a revision you read earlier, put `expectedRevision` in `changes`.
- `updateExperience(guid, experienceID, changes, { retryOnConflict: true })` reads again, lays `changes` over the new state and saves once more, at most one retry, and only for that revision conflict (a taken name or a locked running test is still thrown). It is off by default: a retry puts a change decided against the old state on top of someone else's edit, which is right for a change that stands alone (a description, a priority, raising traffic) and wrong for one that depends on what it replaces. New type: `UpdateExperienceOptions`.
- `saveExperience` with a `clientRequestID` on a create makes a retry safe: after a lost response, send the same key again and you get the experience the first request made (same `experienceID`), not a duplicate. A different key makes another experience.

- **Audience rules are typed exactly (PROD-3288).** `AudienceCondition` is now a union with one member per condition type and operator class, so the type decides the operators, whether `key` is needed (`query`, `campaign`, `trait`) and what the value can be: `device` takes `mobile`, `tablet` or `desktop`, `campaign` keys are `utm_*` fields, `gt` takes a number, `in` takes a non-empty `values` list, `exists` takes no value. Groups hold at least one rule and nest to the API's three levels (`AudienceRules`, `AudienceGroup`, new `AudienceLeafGroup`). A condition the API would refuse no longer compiles. New types: `AudienceCampaignKey`, `AudienceLeafGroup`, `AudienceRulesSchema`.
- `personalizationMethods.getAudienceRulesSchema(guid)` reads `GET audiences/schema`: the JSON Schema (draft-07) for an audience's `rules`, generated by the API from the grammar its save validates against (needs a Management API that has the route; before that it is a 404, `NotFoundError`). A save that breaks the grammar is a 400 whose message lists each mistake with its JSON path and what is allowed there, for example `rules.rules[1].op: "contains" is not allowed for country; use one of: eq, neq, in, notIn.`

### Changed

- `updateExperience` used to overwrite a change made by someone else between its read and its save. It now throws `ConflictError` instead (when the API sends a revision). Catch it, read the experience and decide, or pass `retryOnConflict`.

## [3.0.0-beta.2] - 2026-12-07

A beta for trying these out. The keyed variant routes, the running-tests read and the traffic markers are not on the production Management API yet: until they are, these methods get a 404 (`NotFoundError`).

### Added

- **Keyed variant changes (PROD-3288), so an agent can change one variant without touching the others:** `contentMethods.upsertItemVariant(contentID, key, body, guid, locale)` and `removeItemVariant`, and `pageMethods.upsertPageVariant(pageID, key, body, guid, locale)` and `removePageVariant`. Each makes one request to `PUT` or `DELETE .../variants/{key}` (always API v2, new data model) and returns the saved variant, the item's or page's new draft `versionID` and a `diff` (`created`, `removed`, `changedFields` with each field's before and after). An upsert changes only what the body supplies, or creates the variant from `copyOf` (Control by default; refused for a key that already has a variant); nothing is published. `saveContentItem` and `savePage` are unchanged: a `variants` array there still replaces the whole set, and their docs now say so. New types: `ItemVariantUpsertBody`, `ItemVariantChangeResult`, `PageVariantUpsertBody`, `PageVariantChangeResult`, `VariantDiff`, `VariantFieldChange`.

- `ExperienceChange` gains the optional `kind` (`content` or `traffic`), `trafficFrom` and `trafficTo`: a running A/B
  test's traffic share can be raised, and each raise is a marker on its results. Types only; nothing is renamed.

### Fixed

- The `startExperience` doc comment no longer mentions a limit of five active experiences. The rule is one running (active or paused) experience per Component, item or page; pausing the blocker doesn't free the target, only ending it does.

## [3.0.0-beta.1] - 2026-12-07

A beta for trying these out. The personalization, content usage analytics and direct upload routes are not on the production Management API yet: until they are, the personalization and analytics methods get a 404 (`NotFoundError`), and `uploadFile` keeps using `asset/upload`.

### Added

- **Personalization (PROD-3288): `client.personalizationMethods`**, for instances on the new data model. It calls the personalization routes on API v2 (they exist there only, so it always sends v2, whatever `Options.apiVersion` says) and covers every route a client uses:
  - Experiences: `listExperiences` (`GET experiences/paged`: filters, search, sort, `skip`/`take`, `typeCounts`), `iterateExperiences` (every page, for `for await`), `getAllExperiences` (`GET experiences`), `getExperience` (with `include=placements`), `getExperienceConflicts`, `saveExperience`, `startExperience` (starts a draft or resumes a paused one), `pauseExperience`, `endExperience`, `promoteExperience`, `deleteExperience`.
  - Results: `getExperienceResults`, `getExperienceConversionKeys`, `getExperiencesSummary`, `getPageEngagement`, `getItemEngagement`.
  - Audiences: `listAudiences`, `getAudience`, `saveAudience`, `deleteAudience`. Campaigns: `listCampaigns`, `getCampaign`, `saveCampaign`, `deleteCampaign`.
  - `getExperiencesManifest(guid, locale, mode)`.
  - Types for every request and response (`Experience`, `ExperienceSaveRequest`, `ExperienceConflict`, `Audience`, `AudienceRules`, `Campaign`, `ExperienceResults`, and the rest), and TSDoc on each method with the rules that block an experience from starting (per placement; running means active or paused; variants never block; drafts can always be saved; items in a dynamic page's list can have variants and experiences, items inside a nested list can't).
- `personalizationMethods.updateExperience(guid, experienceID, changes)`: reads the experience, lays `changes` (an `ExperienceUpdate`) over it and saves the whole thing, so a field you don't name keeps its value (`saveExperience` resets it); `null` clears a nullable field, `variants` and `rules` replace the list. A change made by someone else between the read and the save is overwritten (the API has no version check on a save).
- **Content usage analytics (PROD-3288): `client.analyticsMethods`**, for instances on the new data model: `getUsageTop` (the most requested items, pages and lists; `type`, `locale`, `take` 1 to 100), `getUsageItem`, `getUsagePage` (one object's totals and a row per day) and `getUsageSummary` (all CDN requests by kind, by who asked and by day), over `GET analytics/usage/...`. API v2 only, so it always sends v2 and throws `NewDataModelRequiredError` on a Classic instance, like the personalization methods. Types for every response, and `MAX_USAGE_TOP_ROWS`.
- A 409 on `startExperience` is a `ConflictError` carrying the API's message that names the blocking experience.
- `NewDataModelRequiredError` (a subclass of `Exception`): thrown by every personalization method, before it sends anything, when the instance is on the Classic data model. It uses the same data model lookup as `apiVersion: "auto"` (once per instance); with `apiVersion: "v2"` there is no lookup.
- `assetMethods.uploadFile` goes straight to the instance's Azure storage when the Management API offers an upload URL for the instance (`POST media/upload-url`, then `media/upload-url/{id}/complete`): one PUT for a file up to 64 MB, 16 MB blocks above that (`blockThresholdBytes`, `blockSizeBytes`). The API is asked once per instance; where it doesn't offer the route (404, 405, 501 or 503) the file goes through `asset/upload` as before. `UploadFileOptions.direct = false` forces `asset/upload`, and so does `assetGuid` for now. `UploadedFile.route` is now `"direct" | "multipart"`. The call's signature is unchanged.

## [3.0.0-beta.0] - 2026-12-06

The first version for instances on the new data model. It also works on Classic instances, where it sends the same requests 2.x does after one lookup per instance.

### Breaking changes

Each with what to do when moving from 2.x.

- **The client picks the API version per instance (`apiVersion: "auto"` by default).** Before an instance's first call, the client asks `GET /api/v1/instance/{guid}/data-model` once and remembers the answer for that `Options` object. Classic instances then get exactly the v1 requests 2.x sent; instances on the new data model get every call (reads included) on `/api/v2/`. An API without the endpoint (404) is treated as Classic. If the API answers a call with 409, the client asks again and, only when the answer names the other version, sends the call once more on it. *Migration:* nothing for most callers. To keep 2.x's requests exactly (no lookup), set `apiVersion: "v1"`.
- **Batch polling has defaults and doesn't hide errors.** A method that waits for its batch now checks every 2 s, at most 300 times (10 minutes), unless `duration` and `retryCount` say otherwise. In 2.x, with neither set, it polled back to back with no limit; `retryCount` also counted each check twice. When it stops waiting it throws `BatchTimeoutError` (with the batch), and an error reading the batch is thrown as it is (with the API's status) instead of "Timeout exceeded but operation still in progress". *Migration:* set `duration` and `retryCount` if you relied on the old timing; catch `BatchTimeoutError` instead of matching the "Timeout exceeded" text.
- **axios 1.x** (was 0.27). The SDK's own axios instances and `ClientInstance.getInstance` now return axios 1.x objects. *Migration:* only code that reached into the SDK's axios instances is affected; check it against axios 1.x.
- **Node 18 or later** (`engines`). `uploadFile` uses the built-in `FormData` and `Blob`. *Migration:* upgrade from Node 16.
- **Workflow comments are encoded and left out when empty.** 2.x sent `?comments=null` when there was no comment, which the API stored as the text "null", and didn't encode the comment. *Migration:* none; batches no longer get a "null" comment.
- **Corrected types.** `instanceUserMethods.getUsers` returns `WebsiteUser[]` (the API always returned a list; 2.x typed it as one user). `Options.baseUrl`, `duration`, `retryCount` and `refresh_token` are optional. *Migration:* drop casts written around the old types.

### Added

- `Options.apiVersion` (`"auto"`, `"v1"`, `"v2"`), `instanceMethods.getDataModel(guid)`.
- New data model types: `guid` on content items and pages (`properties.guid`), models, containers, page models, media and galleries; `Model.allowVariants`; `ContentItem.variants` and `PageItem.variants` (`ContentItemVariant`, `PageVariant`) with the save rules in their docs; `keepVariants(item)`.
- `identityMethods.lookup(guid, kind, guids)` and `identityMethods.adopt(guid, items)` (find rows by GUID; give rows their source's GUIDs).
- `assetMethods.uploadFile(guid, file, options)`: one call for Node and the browser. Takes a path, `Blob` or `File`, `Buffer` or byte array, or a stream; picks the content type; streams a path from disk on Node 19.8+; reports progress; retries transient failures; takes a folder, gallery, asset GUID and focal point; returns the media item.
- Errors by status, all subclasses of `Exception` (now exported): `BadRequestError`, `AuthenticationError`, `PermissionDeniedError`, `NotFoundError`, `ConflictError`, `RateLimitError`, `InternalServerError`, `ConnectionError`, plus `BatchTimeoutError`. Each carries `statusCode` and the API's `apiMessage`.
- `contentMethods.iterateContentList` and `assetMethods.iterateMedia`: every page, for `for await`.
- Clearer names beside the 2.x ones: `unpublishContent`, `requestContentApproval`, `unpublishPage`, `requestPageApproval`, `getPageTemplateByName`, `listWebhooks`, `getContentModels(guid, { includeDefaults, includeComponents })`, `getComponentModels(guid)`.
- `Options.timeoutMs` and `Options.onRequest` (called after each request with its method, URL, API version, status and time).
- JSDoc on every public method. Exported: `ListParams`, `ContentListFilterModel`, the history types.

### Deprecated

- `assetMethods.upload(formData, ...)`: use `uploadFile`.
- `unPublishContent`, `contentRequestApproval`, `unPublishPage`, `pageRequestApproval`, `getPageTemplateName`, `webhookList`, `getContentModules`, `getPageModules`: use the clearer names above. They still work.
- `Options.refresh_token`: never read.

## [2.0.0] - Unreleased (proposed)

The 0.x line, renamed. The same API as 0.3.0-beta.0. The jump from 0.3 to 2.0 matches `@agility/content-fetch`, where 2.x is the Classic line. Fixes for Classic-only users are made on `release/2.x` and published under the npm dist-tag `release-2.x` once 3.x is `latest`.

### Added (since 0.2.2)

- Model availability: `modelMethods.getModelAvailability`, `getAllModelAvailability`, `saveModelAvailability`; `Model.isVisible`; `Sitemap.referenceName`.

## Before 2.0.0

Versions 0.1.x to 0.3.0-beta.0 have no changelog. Their commits are the record.
