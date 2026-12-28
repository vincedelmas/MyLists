import {MediaType} from "@/shared/utils/enums";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import type {ProviderSearchResult, ProviderSearchResults} from "@/shared/types/provider.types";


export const searchBooksWithLocalFallback = async (
    query: string,
    page: number,
    advancedFilters?: AdvancedSearchFilters,
): Promise<ProviderSearchResults> => {
    const booksModule = getMediaModule(MediaType.BOOKS);
    const booksProvider = booksModule.getExternalProvider();
    if (advancedFilters || page !== 1) {
        return booksProvider.search(query, page, advancedFilters);
    }

    const [apiResults, dbResults] = await Promise.all([
        booksProvider.search(query, page, advancedFilters),
        booksModule.service.searchByName(query),
    ]);

    const dbApiIds = new Set(dbResults.map((result) => String(result.id)));
    return {
        hasNextPage: apiResults.hasNextPage,
        data: [...dbResults, ...apiResults.data.filter((result) => !dbApiIds.has(String(result.id)))],
    };
};


export const enrichSearchResultsWithMembership = (userId: number, items: ProviderSearchResult[]) => {
    const itemsByMediaType = new Map<MediaType, ProviderSearchResult[]>();
    for (const item of items) {
        const mediaType = item.itemType as MediaType;
        const group = itemsByMediaType.get(mediaType);

        if (group) group.push(item);
        else itemsByMediaType.set(mediaType, [item]);
    }

    const membershipByItem = new Map<string, { mediaId: number; inCurrentUserList: boolean }>();

    for (const [mediaType, mediaItems] of itemsByMediaType) {
        const mediaService = getMediaModule(mediaType).service;
        const storedMedia = mediaService.findByApiIds(mediaItems.map(({ id }) => id));
        const userMediaIds = new Set(mediaService.findUserMediaIds(userId, storedMedia.map(({ id }) => id)));

        for (const { id, apiId } of storedMedia) {
            membershipByItem.set(`${mediaType}:${apiId}`, {
                mediaId: id,
                inCurrentUserList: userMediaIds.has(id),
            });
        }
    }

    return items.map((item) => ({
        ...item,
        ...membershipByItem.get(`${item.itemType}:${item.id}`),
    }));
};
