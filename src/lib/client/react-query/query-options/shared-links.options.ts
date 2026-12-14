import {queryOptions} from "@tanstack/react-query";
import {SharedLinkTarget, SharedListSearch} from "@/lib/schemas/shared-links.schema";
import {getOwnSharedLinks, getSharedList, getSharedListFilters} from "@/lib/server/functions/shared-links";


export type SharedListData = Awaited<ReturnType<typeof getSharedList>>;
export type OwnSharedLinkItem = Awaited<ReturnType<typeof getOwnSharedLinks>>[number];


export const ownSharedLinksQueryKey = ["shared-links", "own"] as const;

export const sharedListQueryKey = (token: string) => ["shared-list", token] as const;


export const ownSharedLinksOptions = queryOptions({
    queryKey: ownSharedLinksQueryKey,
    queryFn: () => getOwnSharedLinks(),
});


export const sharedListOptions = (token: string, filters: SharedListSearch) => queryOptions({
    queryKey: [...sharedListQueryKey(token), filters] as const,
    queryFn: () => getSharedList({ data: { token, filters } }),
});


export const sharedListFiltersOptions = (token: string) => queryOptions({
    queryKey: ["shared-list-filters", token] as const,
    queryFn: () => getSharedListFilters({ data: { token } }),
});


export const findMatchingSharedLink = (links: readonly OwnSharedLinkItem[] | undefined, target: SharedLinkTarget) => {
    return links?.find((link) => {
        if (link.targetKind !== target.targetKind) return false;
        if (target.targetKind === "tracking") return link.mediaType === target.mediaType;
        if (target.targetKind === "dynamic") return link.dynamicListId === target.dynamicListId;
        return link.collectionId === target.collectionId;
    });
};
