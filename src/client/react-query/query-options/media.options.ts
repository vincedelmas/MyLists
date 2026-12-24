import type {SimpleSearch} from "@/shared/schemas/common.schema";
import type {MediaCatalogBrowseFilters} from "@/shared/schemas/media-filters.schema";
import type {ReleaseCalendarRange} from "@/shared/schemas/release-calendar.schema";
import {queryOptions} from "@tanstack/react-query";
import {MediaCategory, MediaType} from "@/shared/utils/enums";
import {getTrendsMedia} from "@/server/functions/trends";
import type {MediaFilterSearchSource} from "@/shared/types/media-list.types";
import {getMediaListSearchFilters, getScopedMediaFilterSearch} from "@/server/functions/media-lists";
import {getReleaseCalendarMedia} from "@/server/functions/release-calendar";
import type {MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import {
    checkGameHltb,
    getGameCompatiblePlatforms,
    getMediaCategoryDetails,
    getMediaCommunityActivity,
    getMediaDetails,
    getMediaDetailsToEdit,
    resolveExternalMedia
} from "@/server/functions/media-details";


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
    queryFn: () => source.type === "tracking"
        ? getMediaListSearchFilters({ data: { mediaType, field, query, username: source.username } })
        : getScopedMediaFilterSearch({ data: { mediaType, field, query, source } }),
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
