import {ApiProviderType} from "@/shared/utils/enums";
import {tmdbSearchFilterDefinition} from "@/client/components/search/TmdbSearchFilters";
import {bookSearchFilterDefinition} from "@/client/components/media/books/BookSearchFilters";
import {gameSearchFilterDefinition} from "@/client/components/media/games/GameSearchFilters";
import type {AdvancedSearchFilterDefinition} from "@/client/components/search/advanced-search.types";


const advancedSearchConfigs: Partial<Record<ApiProviderType, AdvancedSearchFilterDefinition>> = {
    [ApiProviderType.TMDB]: tmdbSearchFilterDefinition,
    [ApiProviderType.BOOKS]: bookSearchFilterDefinition,
    [ApiProviderType.IGDB]: gameSearchFilterDefinition,
};


export const getAdvancedSearchConfig = (provider: ApiProviderType) => {
    return advancedSearchConfigs[provider];
};
