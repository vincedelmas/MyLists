import type {SimpleSearch} from "@/lib/schemas/common.schema";
import type {MediaCatalogBrowseFilters} from "@/lib/schemas/media-filters.schema";
import type {ReleaseCalendarRange} from "@/lib/schemas/release-calendar.schema";
import {queryOptions} from "@tanstack/react-query";
import {MediaCategory, MediaType} from "@/lib/utils/enums";
import {getTrendsMedia} from "@/lib/server/functions/trends";
import type {MediaFilterSearchSource} from "@/lib/types/media-list.types";
import {getMediaListSearchFilters} from "@/lib/server/functions/media-lists";
import {getCollectionSearchFilters} from "@/lib/server/functions/collections";
import {getSharedListSearchFilters} from "@/lib/server/functions/shared-links";
import {getReleaseCalendarMedia} from "@/lib/server/functions/release-calendar";
import {getDynamicListSearchFilters} from "@/lib/server/functions/dynamic-lists";
import type {MediaMetadataFilterKey} from "@/lib/media-definitions/definition.registry";
import {getMonthlyActivityFilterSearch} from "@/lib/server/functions/user-monthly-activity";
import {
    checkGameHltb,
    getGameCompatiblePlatforms,
    getMediaCategoryDetails,
    getMediaCommunityActivity,
    getMediaDetails,
    getMediaDetailsToEdit,
    resolveExternalMedia
} from "@/lib/server/functions/media-details";


export const releaseCalendarOptions = (username: string, range: ReleaseCalendarRange) => queryOptions({
    queryKey: ["release-calendar", username, range] as const,
    queryFn: () => getReleaseCalendarMedia({ data: range }),
    staleTime: 5 * 60 * 1000,
});


export const trendsOptions = queryOptions({
    queryKey: ["trends"],
    queryFn: () => getTrendsMedia(),
    meta: { errorToastMessage: "An error occurred fetching the trends." },
});


export const mediaExternalOptions = (mediaType: MediaType, apiId: string) => queryOptions({
    queryKey: ["media-details", "external", mediaType, apiId] as const,
    queryFn: () => resolveExternalMedia({ data: { mediaType, apiId } }),
})


export const mediaDetailsOptions = (mediaType: MediaType, mediaId: number) => queryOptions({
    queryKey: ["details", mediaType, mediaId] as const,
    queryFn: () => getMediaDetails({ data: { mediaType, mediaId } }),
});


export const mediaFilterSearchOptions = (source: MediaFilterSearchSource, mediaType: MediaType, field: MediaMetadataFilterKey, query: string) => queryOptions({
    queryKey: ["mediaFilterSearch", source, mediaType, field, query],
    queryFn: () => {
        const data = { mediaType, field, query };

        if (source.type === "tracking") {
            return getMediaListSearchFilters({ data: { ...data, username: source.username } });
        }

        if (source.type === "dynamicList") {
            return getDynamicListSearchFilters({ data: { ...data, id: source.listId } });
        }

        if (source.type === "shared") {
            return getSharedListSearchFilters({ data: { ...data, token: source.token } });
        }

        if (source.type === "activity") {
            return getMonthlyActivityFilterSearch({
                data: {
                    ...data,
                    view: source.view,
                    year: source.year,
                    month: source.month,
                    username: source.username,
                    hiddenOnly: source.hiddenOnly,
                },
            });
        }

        return getCollectionSearchFilters({ data: { ...data, collectionId: source.collectionId, library: source.library } });
    },
});


export const mediaCommunityActivityOptions = (mediaId: number, mediaType: MediaType, search: SimpleSearch = { page: 1, perPage: 8 }) => queryOptions({
    queryKey: ["details", "activity", "community", mediaType, mediaId, search] as const,
    queryFn: () => getMediaCommunityActivity({ data: { mediaId, mediaType, search } }),
});


export const gameHltbOptions = (mediaId: number, lastCheckedAt: string | null, enabled: boolean) => queryOptions({
    queryKey: ["gameHltb", mediaId, lastCheckedAt] as const,
    queryFn: async ({ client }) => {
        const data = await checkGameHltb({ data: { mediaType: MediaType.GAMES, mediaId } });
        client.setQueryData(mediaDetailsOptions(MediaType.GAMES, mediaId).queryKey, (oldData) => (
            oldData ? { ...oldData, media: { ...oldData.media, ...data } } : oldData
        ));
        return data;
    },
    staleTime: Infinity,
    enabled: typeof window !== "undefined" && enabled,
});


export const gameCompatiblePlatformsOptions = (mediaId: number, enabled: boolean) => queryOptions({
    queryKey: ["gameCompatiblePlatforms", mediaId] as const,
    queryFn: () => getGameCompatiblePlatforms({ data: { mediaType: MediaType.GAMES, mediaId } }),
    staleTime: 10 * 60 * 1000,
    enabled,
});


export const editMediaDetailsOptions = (mediaType: MediaType, mediaId: number) => queryOptions({
    queryKey: ["editDetails", mediaType, mediaId],
    queryFn: () => getMediaDetailsToEdit({ data: { mediaType, mediaId } }),
    gcTime: 0,
    staleTime: 0,
});


export const mediaCategoryDetailsOptions = (mediaType: MediaType, category: MediaCategory, name: string, filters: MediaCatalogBrowseFilters) => queryOptions({
    queryKey: ["mediaCategoryDetails", mediaType, category, name, filters],
    queryFn: () => getMediaCategoryDetails({ data: { mediaType, category, name, filters } }),
});
