import { ContentSectionDefinition } from "./contentSectionDefinition";

export class PageModel{
    doesPageTemplateHavePages: boolean;
    pageTemplateID: number | null;
    digitalChannelTypeID: number | null;
    digitalChannelTypeName: string | null;
    agilityCode: boolean;
    pageTemplateName: string | null;
    relativeURL: string | null;
    pageNames: string | null;
    isDeleted: boolean;
    previewUrl: string | null;
    contentSectionDefinitions: (ContentSectionDefinition | null)[] | null;
    /**
     * The permanent GUID (instances on the new data model, PROD-3533): the same in every locale and version, and
     * kept when the row is copied to another instance. Left out where the instance doesn't store GUIDs yet. On a
     * create it is optional (the GUID to give the new row; 409 when another row already has it); a save never changes it.
     */
    guid?: string | null;
}