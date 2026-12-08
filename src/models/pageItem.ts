import { VariantDiff } from "./variantChange";
import { SeoProperties } from "./contentItem";
import { GeoProperties } from "./geo";

export class PageItem {
    pageID: number | null;
    name: string | null;
    path: string | null;
    title: string | null;
    menuText: string | null;
    pageType: string | null;
    templateName: string | null;
    redirectUrl: string | null;
    securePage: boolean | null;
    excludeFromOutputCache: boolean | null;
    visible: PageVisible | null;
    seo: SeoProperties | null;
    /**
     * GEO / AEO properties. On save, three states:
     * - left out (`undefined`): everything stored is kept;
     * - `null`: the whole block is cleared;
     * - an object: each property in it is applied (a property set to `null` clears just that
     *   property, one left out is kept; see `GeoProperties`).
     *
     * Absent from responses when the page has no GEO data.
     */
    geo?: GeoProperties | null;
    scripts: PageScripts | null;
    dynamic: PageDynamic | null;
    properties: PageItemProperties | null;
    zones: {[key: string]: PageModule[]} | null;
    parentPageID: number | null;
    placeBeforePageItemID: number | null;
    channelID: number | null;
    releaseDate: string | null;
    pullDate: string | null;
    /**
     * The page's variants (instances on the new data model). Left out of reads when the page has none. A variant
     * can differ from the page (Control) in its title, its SEO values and the components in its zones.
     *
     * On save, the same rule as `ContentItem.variants`: leave it out to keep what is stored (and for a page that never
     * had any), otherwise send the whole set (`[]` removes them all); keep one with `{ id, key }`, rename with its
     * `id` and a new `key`, add one with no `id` (`copyOf: "control"` or another variant's `id`).
     *
     * To add one variant or change one variant without sending the set, use `upsertPageVariant` and `removePageVariant`:
     * a whole-set save deletes a variant you leave out.
     */
    variants?: PageVariant[] | null;
}

/** One variant of a page (instances on the new data model). See `PageItem.variants`. */
export class PageVariant {
    /** The variant's id on the page. Leave it out for a new variant. Never reused. */
    id?: number | null;
    /** The key a site selects the variant by. Required on every entry of a save. */
    key?: string | null;
    /** The variant's page title. */
    title?: string | null;
    /** Editor-only note, at most 500 characters. On save, left out keeps it; `""` clears it. */
    description?: string | null;
    /** The variant's own SEO values; a value left out falls back to the page's. The canonical URL and robots are the page's. */
    seo?: PageVariantSeo | null;
    /** The variant's zones, in the page's own zones shape. Shared zones are always the page's own. */
    zones?: { [key: string]: PageModule[] } | null;
    /** Save only, for a new variant: `"control"`, or the `id` of the variant to copy. */
    copyOf?: "control" | number | null;
}

/** The body of `upsertPageVariant`: a keyed change to one variant of a page. */
export interface PageVariantUpsertBody {
    /** The variant's page title. Left out keeps it. */
    title?: string;
    /** Editor-only note, at most 500 characters. Left out keeps it; `""` clears it. */
    description?: string;
    /** The SEO values to set. Each value sent replaces that value; the ones left out stay as they are. */
    seo?: PageVariantSeo;
    /**
     * The variant's zones, in the page's own zones shape. Sent, they replace ALL of that variant's zones (a zone left
     * out is emptied) and no other variant's. Left out keeps the variant's components.
     */
    zones?: { [key: string]: PageModule[] };
    /** A NEW variant only: `"control"` (the default), or the id (or key) of another variant. A key that already has a variant refuses `copyOf` (400). */
    copyOf?: "control" | number | string;
}

/** What `upsertPageVariant` and `removePageVariant` return. */
export interface PageVariantChangeResult {
    /** The variant as saved (for a removal, as it was before). */
    variant: PageVariant | null;
    /** The page's newest version after the call: a new draft version when something changed. Nothing is published. */
    versionID: number | null;
    /** The save's batch. */
    batchID: number | null;
    diff: VariantDiff;
}

export class PageVariantSeo {
    metaDescription?: string | null;
    metaKeywords?: string | null;
    metaHTML?: string | null;
    title?: string | null;
    ogImage?: string | null;
}

export class PageVisible {
    menu: boolean | null;
    sitemap: boolean | null;
}

export class PageScripts {
    excludedFromGlobal: boolean;
    top: string | null;
    bottom: string | null;
}

export class PageDynamic {
    referenceName: string | null;
    fieldName: string | null;
    titleFormula: string | null;
    menuTextFormula: string | null;
    pageNameFormula: string | null;
    visibleOnMenu: boolean | null;
    visibleOnSitemap: boolean | null;
}

export class PageItemProperties {
    state: number | null;
    modified: string | null;
    versionID: number | null;
    /**
     * The permanent GUID (instances on the new data model, PROD-3533): the same in every locale and version, and
     * kept when the row is copied to another instance. Left out where the instance doesn't store GUIDs yet. On a
     * create it is optional (the GUID to give the new row; 409 when another row already has it); a save never changes it.
     */
    guid?: string | null;
}

export class PageModule {
    module: string | null;
    item: any | null;
}

export interface Dictionary<T> {
    [Key: string]: T;
}