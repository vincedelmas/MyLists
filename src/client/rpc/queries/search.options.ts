import {ApiProviderType} from "@/shared/utils/enums";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {keepPreviousData, queryOptions} from "@tanstack/react-query";
import {countAdvancedSearchFilters, hasSearchCriteria} from "@/shared/utils/media/advanced-search";
import {rpc} from "@/client/rpc/client";


export const commandPaletteOptions = (query: string, enabled: boolean) => {
    const trimmedQuery = query.trim();

    return queryOptions({
        queryKey: ["commandPalette", trimmedQuery] as const,
        queryFn: () => rpc.search.commandPalette({ query: trimmedQuery }),
        staleTime: 1000 * 30,
        placeholderData: keepPreviousData,
        enabled: enabled && trimmedQuery.length >= 2,
    });
};


export const navSearchOptions = (query: string, page: number, apiProvider: ApiProviderType, advancedFilters?: AdvancedSearchFilters) => {
    const trimmedQuery = query.trim();

    return queryOptions({
        queryKey: ["navSearch", trimmedQuery, page, apiProvider, advancedFilters],
        queryFn: () => rpc.search.query({ query: trimmedQuery, page, apiProvider, advancedFilters }),
        meta: {
            searchAnalytics: {
                page,
                provider: apiProvider,
                advanced_filter_count: countAdvancedSearchFilters(advancedFilters),
            },
        },
        staleTime: 1000 * 60 * 2,
        enabled: hasSearchCriteria(trimmedQuery, apiProvider, advancedFilters),
    });
};


export const gameAdvancedSearchOptions = () => queryOptions({
    queryKey: ["advancedSearchOptions", ApiProviderType.IGDB],
    queryFn: () => rpc.search.gameAdvancedOptions(),
    staleTime: 1000 * 60 * 60 * 24,
});
