import {MediaType} from "@/shared/utils/enums";
import type {CommunitySearch} from "@/shared/schemas/collections.schema";
import type {MediaBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export type CollectionDetailsReadData = Awaited<ReturnType<typeof rpc.collections.getDetails>>;
export type CollectionSummaryData = Awaited<ReturnType<typeof rpc.collections.getCommunity>>["items"][number];


export const collectionDetailsReadQueryKey = (collectionId: number) => {
    return ["collections", "details", "read", collectionId] as const;
};


export const collectionFilterOptionsQueryKey = (collectionId: number) => {
    return ["collections", "filters", collectionId] as const;
};


export const collectionDetailsReadOptions = (collectionId: number, filters: MediaBrowseFilters) => queryOptions({
    queryKey: [...collectionDetailsReadQueryKey(collectionId), filters] as const,
    queryFn: () => rpc.collections.getDetails({ collectionId, ...filters }),
});


export const collectionFilterOptionsQuery = (collectionId: number, library?: MediaBrowseFilters["library"]) => queryOptions({
    queryKey: [...collectionFilterOptionsQueryKey(collectionId), library] as const,
    queryFn: () => rpc.collections.getFilters({ collectionId, library }),
});


export const collectionDetailsEditOptions = (collectionId: number) => queryOptions({
    queryKey: ["collections", "details", "edit", collectionId] as const,
    queryFn: () => rpc.collections.getEditDetails({ id: collectionId }),
});


export const communityCollectionsOptions = (search: CommunitySearch) => queryOptions({
    queryKey: ["collections", "community", search] as const,
    queryFn: () => rpc.collections.getCommunity(search),
});


export const mediaCommunityCollectionsOptions = (mediaId: number, mediaType: MediaType) => queryOptions({
    queryKey: ["details", "collections", "community", mediaType, mediaId],
    queryFn: () => rpc.collections.getMediaCommunity({ mediaId, mediaType }),
});


export const userCollectionMembershipsOptions = (mediaId: number, mediaType: MediaType, isOpen: boolean) => queryOptions({
    queryKey: ["collections", "memberships", mediaType, mediaId] as const,
    queryFn: () => rpc.collections.getMemberships({ mediaId, mediaType }),
    enabled: isOpen,
});
