import {queryOptions} from "@tanstack/react-query";
import type {UserListViewsSearch} from "@/lib/schemas/media-lists.schema";
import {getListsCollections, getUserListViews} from "@/lib/server/functions/lists";


export const userListViewsOptions = (filters: UserListViewsSearch & { username: string }) => queryOptions({
    queryKey: ["dynamic-lists", "user", filters.username, "hub", filters] as const,
    queryFn: () => getUserListViews({ data: filters }),
});


export const listsCollectionsOptions = (filters: UserListViewsSearch & { username: string }) => queryOptions({
    queryKey: ["collections", "user", "hub", filters] as const,
    queryFn: () => getListsCollections({ data: filters }),
});
