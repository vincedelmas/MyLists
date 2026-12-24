import {MediaType} from "@/shared/utils/enums";
import type {CommunitySearch} from "@/shared/schemas/collections.schema";
import type {MediaBrowseFilters} from "@/shared/schemas/media-filters.schema";
import {queryOptions} from "@tanstack/react-query";
import {
    getCollectionFilters,
    getCommunityCollections,
    getEditCollectionDetails,
    getMediaCommunityCollections,
    getReadCollectionDetails,
    getUserCollectionMemberships,
} from "@/server/functions/collections";


export type CollectionDetailsReadData = Awaited<ReturnType<typeof getReadCollectionDetails>>;
export type CollectionSummaryData = Awaited<ReturnType<typeof getCommunityCollections>>["items"][number];


export const collectionDetailsReadQueryKey = (collectionId: number) => {
    return ["collections", "details", "read", collectionId] as const;
};


export const collectionFilterOptionsQueryKey = (collectionId: number) => {
    return ["collections", "filters", collectionId] as const;
};


export const collectionDetailsReadOptions = (collectionId: number, filters: MediaBrowseFilters) => queryOptions({
    queryKey: [...collectionDetailsReadQueryKey(collectionId), filters] as const,
    queryFn: () => getReadCollectionDetails({ data: { collectionId, ...filters } }),
});


export const collectionFilterOptionsQuery = (collectionId: number, library?: MediaBrowseFilters["library"]) => queryOptions({
    queryKey: [...collectionFilterOptionsQueryKey(collectionId), library] as const,
    queryFn: () => getCollectionFilters({ data: { collectionId, library } }),
});


export const collectionDetailsEditOptions = (collectionId: number) => queryOptions({
    queryKey: ["collections", "details", "edit", collectionId] as const,
    queryFn: () => getEditCollectionDetails({ data: { id: collectionId } }),
});


export const communityCollectionsOptions = (search: CommunitySearch) => queryOptions({
    queryKey: ["collections", "community", search] as const,
    queryFn: () => getCommunityCollections({ data: search }),
});


export const mediaCommunityCollectionsOptions = (mediaId: number, mediaType: MediaType) => queryOptions({
    queryKey: ["details", "collections", "community", mediaType, mediaId],
    queryFn: () => getMediaCommunityCollections({ data: { mediaId, mediaType } }),
});


export const userCollectionMembershipsOptions = (mediaId: number, mediaType: MediaType, isOpen: boolean) => queryOptions({
    queryKey: ["collections", "memberships", mediaType, mediaId] as const,
    queryFn: () => getUserCollectionMemberships({ data: { mediaId, mediaType } }),
    enabled: isOpen,
});
