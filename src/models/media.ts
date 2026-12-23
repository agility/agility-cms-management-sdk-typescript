export class Media {
    hasChildren: boolean;
    mediaID: number;
    fileName: string;
    containerID: number;
    containerOriginUrl: string;
    containerEdgeUrl: string;
    originKey: string;
    modifiedBy: number | null;
    modifiedByName: string | null;
    dateModified: string | null;
    size: number;
    isFolder: boolean;
    isDeleted: boolean;
    mediaGroupingID: number;
    mediaGroupingName: string | null;
    mediaGroupingSortOrder: number;
    contentType: string;
    gridThumbnailID: number | null;
    gridThumbnailSuffix: string | null;
    rowNumber: number | null;
    originUrl: string;
    edgeUrl: string;
    isImage: boolean | null;
    isSvg: boolean | null;
    /**
     * The permanent GUID (instances on the new data model, PROD-3533): the same in every locale and version, and
     * kept when the row is copied to another instance. Left out where the instance doesn't store GUIDs yet. On a
     * create it is optional (the GUID to give the new row; 409 when another row already has it); a save never changes it.
     */
    guid?: string | null;
}

export class AssetMediaList {
    assetMedias: (Media | null)[];
    totalCount: number | null;
}