import {queryOptions} from "@tanstack/react-query";
import type {UserListViewsSearch} from "@/shared/schemas/media-lists.schema";
import {rpc} from "@/client/rpc/client";


export const userListViewsOptions = (filters: UserListViewsSearch & { username: string }) => queryOptions({
    queryKey: ["dynamic-lists", "user", filters.username, "hub", filters] as const,
    queryFn: () => rpc.lists.getViews(filters),
});


export const listsCollectionsOptions = (filters: UserListViewsSearch & { username: string }) => queryOptions({
    queryKey: ["collections", "user", "hub", filters] as const,
    queryFn: () => rpc.lists.getCollections(filters),
});
