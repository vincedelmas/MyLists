import {MediaType} from "@/shared/utils/enums";
import type {MediaListArgs} from "@/shared/schemas/media-lists.schema";
import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const mediaListOptions = (mediaType: MediaType, username: string, search: MediaListArgs) => queryOptions({
    queryKey: ["userList", mediaType, username, search] as const,
    queryFn: () => rpc.lists.getMediaList({ mediaType, username, args: search }),
});


export const userListHeaderOption = (mediaType: MediaType, username: string) => queryOptions({
    queryKey: ["userList", "header", username, mediaType] as const,
    queryFn: () => rpc.lists.getHeader({ mediaType, username }),
});


export const listFiltersOptions = (mediaType: MediaType, username: string) => queryOptions({
    queryKey: ["listFilters", mediaType, username] as const,
    queryFn: () => rpc.lists.getFilters({ mediaType, username }),
    staleTime: Infinity,
});


export const historyOptions = (mediaType: MediaType, mediaId: number) => queryOptions({
    queryKey: ["onOpenHistory", mediaType, mediaId],
    queryFn: () => rpc.userMedia.getHistory({ mediaType, mediaId }),
    placeholderData: [],
});


export const tagNamesOptions = (mediaType: MediaType, isOpen: boolean) => queryOptions({
    queryKey: ["tagNames", mediaType] as const,
    queryFn: () => rpc.userMedia.getTagNames({ mediaType }),
    enabled: isOpen,
});
