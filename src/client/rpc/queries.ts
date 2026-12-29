import {orpc} from "@/client/rpc/client";
import {skipToken} from "@tanstack/react-query";
import {ApiProviderType} from "@/shared/utils/enums";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import type {HighlightedMediaTab} from "@/shared/types/profile-custom.types";
import {highlightedMediaSearchSchema} from "@/shared/schemas/user-settings.schema";
import {countAdvancedSearchFilters, hasSearchCriteria} from "@/shared/utils/media/advanced-search";


export const navSearchOptions = (
    query: string,
    page: number,
    apiProvider: ApiProviderType,
    advancedFilters?: AdvancedSearchFilters,
) => {
    const trimmedQuery = query.trim();
    const enabled = hasSearchCriteria(trimmedQuery, apiProvider, advancedFilters);

    return {
        ...orpc.search.query.queryOptions({
            input: { query: trimmedQuery, page, apiProvider, advancedFilters },
            enabled,
            meta: {
                searchAnalytics: {
                    page,
                    provider: apiProvider,
                    advanced_filter_count: countAdvancedSearchFilters(advancedFilters),
                },
            },
        }),
        enabled,
    };
};


export const profileCustomSearchOptions = (
    tab: HighlightedMediaTab,
    query: string,
    options?: { activeOnly?: boolean; enabled?: boolean },
) => {
    const activeOnly = options?.activeOnly ?? false;
    const enabled = options?.enabled ?? true;
    const parsedSearch = highlightedMediaSearchSchema.safeParse({ tab, query, activeOnly });

    return orpc.settings.searchProfileCustom.queryOptions({
        input: enabled && parsedSearch.success ? parsedSearch.data : skipToken,
    });
};
