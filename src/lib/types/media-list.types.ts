import type {NameObj} from "@/lib/types/media-common.types";
import {MediaType, RatingSystemType} from "@/lib/utils/enums";
import type {ActivityPeriod} from "@/lib/schemas/activity.schema";
import type {MediaSortKey} from "@/lib/media-definitions/base/media-sorting";
import type {MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";


export type MediaMetadataFilterOptions = Partial<Record<MediaMetadataFilterKey, NameObj[]>>;


export type ScopedMediaFilterOptions<TagOption extends NameObj = NameObj> = Partial<Record<MediaType, MediaMetadataFilterOptions
    & { genres?: NameObj[]; tags?: TagOption[] }>>;


export type BrowseFilterOptions<TagOption extends NameObj = NameObj> = {
    mediaTypes?: MediaType[];
    activityYears?: number[];
    mediaFilters: ScopedMediaFilterOptions<TagOption>;
};


export type MediaFilterSearchSource =
    | { type: "shared"; token: string }
    | { type: "tracking"; username: string }
    | { type: "dynamicList"; listId: number }
    | { type: "collection"; collectionId: number; library?: "in" | "out" }
    | { type: "activity"; username: string; year: string; month: string; view: ActivityPeriod; hiddenOnly?: boolean };


export type MediaListData<TList> = {
    items: (Omit<TList, "id" | "addedAt" | "lastUpdated" | "total" | "releaseNotificationsEnabled" | "platform"> & {
        pages?: number;
        common: boolean;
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
