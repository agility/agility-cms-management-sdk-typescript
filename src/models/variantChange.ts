/**
 * One field a keyed variant change touched: the value the variant had before the call and the value it has after.
 * For a variant the call created, `before` is the value it was copied from (Control's, or the `copyOf` variant's).
 * An item's `field` is the field's name; a page's is `title`, `description`, `seo.<value>` or `zones.<zone>` (the
 * zone's components as `{ module, title, contentId }`, in order).
 */
export interface VariantFieldChange {
    field: string;
    before: any;
    after: any;
}

/** What a keyed variant change did, for a person or an agent to check. */
export interface VariantDiff {
    /** True when the call made the variant. */
    created: boolean;
    /** True, and only then present, when the call removed the variant. */
    removed?: boolean;
    /** Each field whose value changed. Empty when nothing did (the save then writes no new version). */
    changedFields: VariantFieldChange[];
}
