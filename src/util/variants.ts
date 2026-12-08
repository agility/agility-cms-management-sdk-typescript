import { ContentItemVariant, ContentItem } from "../models/contentItem";
import { PageItem, PageVariant } from "../models/pageItem";

/**
 * The `variants` to send to keep an item's or a page's saved variants exactly as they are, from a read of it:
 * `{ id, key }` for each, in their order. `undefined` when the read has none, so a save leaves `variants` out
 * (sending `[]` for something that never had variants is refused on a classic instance, and means "remove all"
 * on the new data model).
 *
 * Change the result before saving to rename (`key`), remove (leave an entry out), reorder, or add (`{ key, fields }`).
 */
export function keepVariants(read: Pick<ContentItem, "variants"> | Pick<PageItem, "variants"> | null | undefined): { id: number; key: string }[] | undefined {
    const variants = (read?.variants ?? []) as (ContentItemVariant | PageVariant)[];
    const saved = variants.filter((v) => v && typeof v.id === "number" && typeof v.key === "string");
    if (saved.length === 0) return undefined;
    return saved.map((v) => ({ id: v.id as number, key: v.key as string }));
}
