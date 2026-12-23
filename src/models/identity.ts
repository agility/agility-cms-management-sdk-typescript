/** The kinds of rows that have permanent GUIDs (PROD-3533). */
export type IdentityKind = "model" | "container" | "item" | "page" | "pageModel" | "redirect" | "asset" | "gallery";

/** What `identityMethods.lookup` returns: which rows of one kind have the GUIDs asked for. */
export class IdentityLookupResult {
    kind!: string;
    /** Each GUID a row in the instance has, with that row's ID. GUIDs no row has are left out. */
    ids!: { [guid: string]: number };
    /** False when the instance doesn't store GUIDs yet (then `ids` is always empty). */
    stored!: boolean;
}

/** One row to give a GUID with `identityMethods.adopt`. */
export class IdentityAdoptEntry {
    kind!: IdentityKind;
    /** The row's ID in this instance (contentID for an item, pageID for a page, ...). */
    id!: number;
    /** The GUID to give it: usually its source row's, in another instance. */
    guid!: string;
}

export type IdentityAdoptOutcome = "adopted" | "unchanged" | "conflict" | "notFound" | "notStored";

/** What `identityMethods.adopt` did to one row. */
export class IdentityAdoptResult {
    kind!: string;
    id!: number;
    guid!: string;
    /** adopted, unchanged, conflict (another row has the GUID: see `existingID`), notFound, or notStored (the instance doesn't store GUIDs yet). */
    result!: IdentityAdoptOutcome;
    /** The GUID the row had before (null when it had none, or wasn't found). */
    previousGuid?: string | null;
    /** For a conflict: the ID of the row that already has the GUID. */
    existingID?: number | null;
}
