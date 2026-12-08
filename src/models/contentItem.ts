import { VariantDiff } from "./variantChange";
import { GeoProperties } from "./geo";

export class ContentItem {
    contentID: number;
    properties: ContentItemProperties;
    fields: { [key: string]: any; };
    seo: SeoProperties | null;
    /**
     * GEO / AEO properties of the page this item generates. Only items in a list that backs a
     * dynamic page carry them. On save, three states:
     * - left out (`undefined`): everything stored is kept;
     * - `null`: the whole block is cleared;
     * - an object: each property in it is applied (a property set to `null` clears just that
     *   property, one left out is kept; see `GeoProperties`).
     *
     * Absent from responses when the item has no GEO data.
     */
    geo?: GeoProperties | null;
    scripts: ContentScripts | null;
    /**
     * The item's variants (instances on the new data model, a model with "Allow variants" on; not a nested item).
     * Part of the item, in tab order, saved, versioned and published with it. Left out of reads for any other item;
     * `[]` when it can have them and has none.
     *
     * On save:
     * - leave it out (`undefined`) to keep what is stored. Do this for an item that never had variants;
     * - otherwise send the WHOLE set: a saved variant left out is removed, and `[]` removes them all;
     * - keep a saved variant unchanged with `{ id, key }` (no `fields`); rename it with its `id` and a new `key`;
     * - add one with no `id`, a `key` and its `fields` (`copyOf: "control"` or another variant's `id` starts it
     *   from that one's fields; what it sends replaces the copied values).
     * At most 10. Keys start with a letter; letters, digits, `_` and `-`; at most 64 characters; unique ignoring
     * case; never `control`. A nested-list or gallery field can't be set on a variant: it is the item's own.
     * On a classic instance a body with `variants` is refused (400). See `keepVariants`.
     *
     * To add one variant or change one variant's fields without sending the set, use `upsertItemVariant` and
     * `removeItemVariant`: a whole-set save deletes a variant you leave out and empties a variant's fields you leave out.
     */
    variants?: ContentItemVariant[] | null;
}

/** One variant of a content item (instances on the new data model). See `ContentItem.variants`. */
export class ContentItemVariant {
    /** The variant's id on the item (1 and up, never reused). Leave it out for a new variant. */
    id?: number | null;
    /** The key experiences and sites select the variant by. Required on every entry of a save. */
    key?: string | null;
    /** Editor-only note, at most 500 characters. On save, left out keeps it; `""` clears it. */
    description?: string | null;
    /** The variant's whole field set (never a diff), as an item's `fields`. Left out on save keeps its fields. */
    fields?: { [key: string]: any } | null;
    /** Save only, for a new variant: `"control"`, or the `id` of the variant to start from. */
    copyOf?: "control" | number | null;
}

/**
 * The body of `upsertItemVariant`: a keyed change to one variant of an item or Component.
 */
export interface ItemVariantUpsertBody {
    /**
     * The fields to set, by field name. An existing variant keeps every field left out; a new variant starts from
     * `copyOf` and each field sent replaces its copied value. A nested-list or gallery field can't be set: a
     * variant's nested lists are its own, made by the save.
     */
    fields?: { [key: string]: any };
    /** Editor-only note, at most 500 characters. Left out keeps it; `""` clears it. */
    description?: string;
    /**
     * A NEW variant only: `"control"` (the default), or the id (or key) of another variant of the item. The new
     * variant gets its own deep copy of every nested list. A key that already has a variant refuses `copyOf` (400).
     */
    copyOf?: "control" | number | string;
}

/** What `upsertItemVariant` and `removeItemVariant` return. */
export interface ItemVariantChangeResult {
    /** The variant as saved (for a removal, as it was before). */
    variant: ContentItemVariant | null;
    /** The item's newest version after the call: a new draft version when something changed. Nothing is published. */
    versionID: number | null;
    /** The save's batch. */
    batchID: number | null;
    diff: VariantDiff;
}

export class ContentItemProperties {
    state: number | null;
    modifiedBy: number | null;
    modified: string | null;
    pullDate: string | null;
    releaseDate: string | null;
    versionID: number | null;
    referenceName: string | null;
    definitionName: string | null;
    itemOrder: number | null;
    /**
     * The permanent GUID (instances on the new data model, PROD-3533): the same in every locale and version, and
     * kept when the row is copied to another instance. Left out where the instance doesn't store GUIDs yet. On a
     * create it is optional (the GUID to give the new row; 409 when another row already has it); a save never changes it.
     */
    guid?: string | null;
}

export class SeoProperties {
    metaDescription: string | null;
    metaKeywords: string | null;
    metaHTML: string | null;
    menuVisible: boolean | null;
    sitemapVisible: boolean | null;

    // Pages and dynamic page list items only: title, canonicalUrl, robots and ogImage. On save each is three-state: left out
    // (`undefined`) keeps the stored value, `null` clears it, and a value replaces it.
    // Responses leave them out when they're not set.

    /** The page's `<title>`, when it differs from the page title. */
    title?: string | null;
    /** The page's canonical URL override. */
    canonicalUrl?: string | null;
    /** The page's robots directives. */
    robots?: SeoRobots | null;
    /** The page's social share (Open Graph) image: an absolute http(s) URL or a site-relative path. */
    ogImage?: string | null;
}

export class SeoRobots {
    /** Whether search engines may index the page. */
    index?: boolean | null;
    /** Whether search engines may follow the page's links. */
    follow?: boolean | null;
}

export class ContentScripts {
    top: string | null;
    bottom: string | null;
}

export class ContentList{
    recordOffset: number | null;
    totalCount: number | null;
    pageSize: number | null;
    items: any[] | null;
}