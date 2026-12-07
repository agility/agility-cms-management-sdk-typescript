import { AssetGroupingType } from "../enums/assetGroupingType";
import { assetMediaGroupingMetaData } from "./assetMediaGroupingMetaData";

export class assetMediaGrouping{
    mediaGroupingID: number | null;
    groupingType: AssetGroupingType | null;
    groupingTypeID: number | null;
    name: string | null;
    description: string | null;
    modifiedBy: number | null;
    modifiedByName: string | null;
    modifiedOn: string | null;
    isDeleted: boolean;
    isFolder: boolean;
    metaData: { [key: string]: assetMediaGroupingMetaData; };
    /**
     * The permanent GUID (instances on the new data model, PROD-3533): the same in every locale and version, and
     * kept when the row is copied to another instance. Left out where the instance doesn't store GUIDs yet. On a
     * create it is optional (the GUID to give the new row; 409 when another row already has it); a save never changes it.
     */
    guid?: string | null;
}