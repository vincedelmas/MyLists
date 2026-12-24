import {MediaType} from "@/shared/utils/enums";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import type {getContainer} from "@/server/core/container";
import type {ProviderSearchResult, ProviderSearchResults} from "@/shared/types/provider.types";


type SearchRegistries = Pick<Awaited<ReturnType<typeof getContainer>>["registries"], "externalProviders" | "mediaService">;


export const searchBooksWithLocalFallback = async (
    registries: SearchRegistries,
    query: string,
    page: number,
    advancedFilters?: AdvancedSearchFilters,
): Promise<ProviderSearchResults> => {
    const booksProvider = registries.externalProviders.get(MediaType.BOOKS);
    if (advancedFilters || page !== 1) {
        return booksProvider.search(query, page, advancedFilters);
    }

    const booksService = registries.mediaService.get(MediaType.BOOKS);
    const [apiResults, dbResults] = await Promise.all([
        booksProvider.search(query, page, advancedFilters),
        booksService.searchByName(query),
    ]);

    const dbApiIds = new Set(dbResults.map((result) => String(result.id)));
    return {
        hasNextPage: apiResults.hasNextPage,
        data: [...dbResults, ...apiResults.data.filter((result) => !dbApiIds.has(String(result.id)))],
    };
};


export const enrichSearchResultsWithMembership = async (registry: SearchRegistries["mediaService"], userId: number, items: ProviderSearchResult[]) => {
    const itemsByMediaType = new Map<MediaType, ProviderSearchResult[]>();
    for (const item of items) {
        const mediaType = item.itemType as MediaType;
        const group = itemsByMediaType.get(mediaType);

        if (group) group.push(item);
        else itemsByMediaType.set(mediaType, [item]);
    }

    const membershipByItem = new Map<string, { mediaId: number; inCurrentUserList: boolean }>();

    await Promise.all([...itemsByMediaType.entries()].map(async ([mediaType, mediaItems]) => {
        const mediaService = registry.get(mediaType);
        const storedMedia = await mediaService.findByApiIds(mediaItems.map(({ id }) => id));
        const userMediaIds = new Set(await mediaService.findUserMediaIds(userId, storedMedia.map(({ id }) => id)));

        for (const { id, apiId } of storedMedia) {
            membershipByItem.set(`${mediaType}:${apiId}`, {
                mediaId: id,
                inCurrentUserList: userMediaIds.has(id),
            });
        }
    }));

    return items.map((item) => ({
        ...item,
        ...membershipByItem.get(`${item.itemType}:${item.id}`),
    }));
};
