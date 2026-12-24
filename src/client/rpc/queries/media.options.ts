import type {SimpleSearch} from "@/shared/schemas/common.schema";
import type {MediaCatalogBrowseFilters} from "@/shared/schemas/media-filters.schema";
import type {ReleaseCalendarRange} from "@/shared/schemas/release-calendar.schema";
import {queryOptions} from "@tanstack/react-query";
import {MediaCategory, MediaType} from "@/shared/utils/enums";
import type {MediaFilterSearchSource} from "@/shared/types/media-list.types";
import type {MediaMetadataFilterKey} from "@/shared/media-definitions/definition.registry";
import {rpc} from "@/client/rpc/client";


export const releaseCalendarOptions = (username: string, range: ReleaseCalendarRange) => queryOptions({
    queryKey: ["release-calendar", username, range] as const,
    queryFn: () => rpc.media.getReleaseCalendar(range),
    staleTime: 5 * 60 * 1000,
});


export const trendsOptions = queryOptions({
    queryKey: ["trends"],
    queryFn: () => rpc.media.getTrends(),
    meta: { errorToastMessage: "An error occurred fetching the trends." },
});


export const mediaExternalOptions = (mediaType: MediaType, apiId: string) => queryOptions({
    queryKey: ["media-details", "external", mediaType, apiId] as const,
    queryFn: () => rpc.media.resolveExternal({ mediaType, apiId }),
});


export const mediaDetailsOptions = (mediaType: MediaType, mediaId: number) => queryOptions({
    queryKey: ["details", mediaType, mediaId] as const,
    queryFn: () => rpc.media.getDetails({ mediaType, mediaId }),
});


export const mediaFilterSearchOptions = (source: MediaFilterSearchSource, mediaType: MediaType, field: MediaMetadataFilterKey, query: string) => queryOptions({
    queryKey: ["mediaFilterSearch", source, mediaType, field, query],
    queryFn: () => source.type === "tracking"
        ? rpc.lists.searchFilters({ mediaType, field, query, username: source.username })
        : rpc.lists.searchScopedFilters({ mediaType, field, query, source }),
});


export const mediaCommunityActivityOptions = (mediaId: number, mediaType: MediaType, search: SimpleSearch = { page: 1, perPage: 8 }) => queryOptions({
    queryKey: ["details", "activity", "community", mediaType, mediaId, search] as const,
    queryFn: () => rpc.media.getCommunityActivity({ mediaId, mediaType, search }),
});


export const gameHltbOptions = (mediaId: number, lastCheckedAt: string | null, enabled: boolean) => queryOptions({
    queryKey: ["gameHltb", mediaId, lastCheckedAt] as const,
    queryFn: async ({ client }) => {
        const data = await rpc.media.checkGameHltb({ mediaType: MediaType.GAMES, mediaId });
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
    queryFn: () => rpc.media.getGamePlatforms({ mediaType: MediaType.GAMES, mediaId }),
    staleTime: 10 * 60 * 1000,
    enabled,
});


export const editMediaDetailsOptions = (mediaType: MediaType, mediaId: number) => queryOptions({
    queryKey: ["editDetails", mediaType, mediaId],
    queryFn: () => rpc.media.getEditableDetails({ mediaType, mediaId }),
    gcTime: 0,
    staleTime: 0,
});


export const mediaCategoryDetailsOptions = (mediaType: MediaType, category: MediaCategory, name: string, filters: MediaCatalogBrowseFilters) => queryOptions({
    queryKey: ["mediaCategoryDetails", mediaType, category, name, filters],
    queryFn: () => rpc.media.getCategoryDetails({ mediaType, category, name, filters }),
});
