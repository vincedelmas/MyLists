import {MediaType} from "@/shared/utils/enums";
import type {ActivityPeriod} from "@/shared/schemas/activity.schema";
import type {MediaSortKey} from "@/shared/media-definitions/base/media-sorting";
import type {MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";


type ScopedMediaFilterOptions = Partial<Record<MediaType, Partial<Record<"genres" | "tags" | MediaMetadataFilterKey, string[]>>>>;


export type BrowseFilterOptions = {
    mediaTypes?: MediaType[];
    activityYears?: number[];
    mediaFilters: ScopedMediaFilterOptions;
};


export type MediaFilterSearchSource =
    | { type: "shared"; token: string }
    | { type: "tracking"; username: string }
    | { type: "dynamicList"; listId: number }
    | { type: "collection"; collectionId: number; library?: "in" | "out" }
    | { type: "activity"; username: string; year: string; month: string; view: ActivityPeriod; hiddenOnly?: boolean };


export type MediaListData<TItem> = {
    items: TItem[];
    pagination: {
        page: number;
        perPage: number;
        totalPages: number;
        totalItems: number;
        sorting: MediaSortKey;
        availableSorting: MediaSortKey[];
    };
};


export type ExportMediaList = {
    mediaName: string;
    externalApiId: string;
    releaseDate: string | null;
};
