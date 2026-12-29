import {MediaType, RatingSystemType} from "@/shared/utils/enums";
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


export type MediaListData<TList> = {
    items: (Omit<
        TList,
        | "id"
        | "total"
        | "addedAt"
        | "duration"
        | "platform"
        | "lastUpdated"
        | "customCover"
        | "customTitle"
        | "customPages"
        | "epsPerSeason"
        | "hltbMainTime"
        | "customLanguage"
        | "customPublisher"
        | "customReleaseDate"
        | "releaseNotificationsEnabled"
    > & {
        pages?: number;
        common?: boolean;
        mediaName: string;
        imageCover: string;
        chapters?: number | null;
        ratingSystem: RatingSystemType;
    })[];
    pagination: {
        page: number;
        perPage: number;
        sorting: MediaSortKey;
        totalPages: number;
        totalItems: number;
        availableSorting: MediaSortKey[];
    };
};


export type ExportMediaList = {
    mediaName: string;
    externalApiId: string;
    releaseDate: string | null;
};
