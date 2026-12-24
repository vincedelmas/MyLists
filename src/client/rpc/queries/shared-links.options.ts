import {queryOptions} from "@tanstack/react-query";
import {SharedLinkTarget, SharedListSearch} from "@/shared/schemas/shared-links.schema";
import {rpc} from "@/client/rpc/client";


export type SharedListData = Awaited<ReturnType<typeof rpc.sharedLinks.getList>>;
export type OwnSharedLinkItem = Awaited<ReturnType<typeof rpc.sharedLinks.getOwn>>[number];


export const ownSharedLinksQueryKey = ["shared-links", "own"] as const;


export const ownSharedLinksOptions = queryOptions({
    queryKey: ownSharedLinksQueryKey,
    queryFn: () => rpc.sharedLinks.getOwn(),
});


export const sharedListOptions = (token: string, filters: SharedListSearch) => queryOptions({
    queryKey: ["shared-list", token, filters] as const,
    queryFn: () => rpc.sharedLinks.getList({ token, filters }),
});


export const sharedListFiltersOptions = (token: string) => queryOptions({
    queryKey: ["shared-list-filters", token] as const,
    queryFn: () => rpc.sharedLinks.getFilters({ token }),
});


export const findMatchingSharedLink = (links: readonly OwnSharedLinkItem[] | undefined, target: SharedLinkTarget) => {
    return links?.find((link) => {
        if (link.targetKind !== target.targetKind) return false;
        if (target.targetKind === "tracking") return link.mediaType === target.mediaType;
        if (target.targetKind === "dynamic") return link.dynamicListId === target.dynamicListId;
        return link.collectionId === target.collectionId;
    });
};
