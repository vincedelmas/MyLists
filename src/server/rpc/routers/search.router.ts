import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import type {ProviderSearchResults} from "@/shared/types/provider.types";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {searchCommandPalette} from "@/server/domain/search/command-palette.repository";
import {querySchema} from "@/shared/schemas/common.schema";
import {navbarSearchSchema} from "@/shared/schemas/search.schema";
import {IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY, ONE_DAY_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";
import {enrichSearchResultsWithMembership, searchBooksWithLocalFallback} from "@/server/domain/search/media-search";
import {AuthRequiredError} from "@/shared/schemas/rpc-errors.schema";
import {authedProcedure, mediaPublicProcedure} from "@/server/rpc/procedures";


export const searchRouter = {
    commandPalette: authedProcedure
        .input(querySchema)
        .handler(async ({ input: { query }, context: { container, currentUser } }) => {
            if (query.length < 2) {
                return { media: [], follows: [], collections: [], dynamicLists: [] };
            }
            const settings = await container.services.account.getMinimalUserSettings(currentUser.id);
            const activeMediaTypes = getActiveMediaTypes(settings);

            return searchCommandPalette(currentUser.id, activeMediaTypes, query);
        }),

    gameAdvancedOptions: mediaPublicProcedure.handler(({ context: { container } }) => {
        const gameProvider = container.registries.externalProviders.get(MediaType.GAMES);

        return container.cacheManager.wrap(
            IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY,
            () => gameProvider.getAdvancedOptions(),
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    }),

    query: mediaPublicProcedure
        .errors({ AUTH_REQUIRED: AuthRequiredError })
        .input(navbarSearchSchema)
        .handler(async ({ input: { query, page, apiProvider, advancedFilters }, context: { container, currentUser }, errors }) => {
            if (query === "" && !advancedFilters) {
                return { hasNextPage: false, data: [] };
            }

            if (apiProvider === ApiProviderType.USERS) {
                return container.services.profile.searchUsers(query, page, currentUser?.id);
            }

            if (!currentUser) {
                throw errors.AUTH_REQUIRED({ message: "Log-in or register to search for media." });
            }

            const providers = container.registries.externalProviders;
            let searchResults: ProviderSearchResults;

            switch (apiProvider) {
                case ApiProviderType.TMDB:
                    searchResults = await providers.get(MediaType.SERIES).search(query, page, advancedFilters);
                    break;
                case ApiProviderType.IGDB:
                    searchResults = await providers.get(MediaType.GAMES).search(query, page, advancedFilters);
                    break;
                case ApiProviderType.MANGA:
                    searchResults = await providers.get(MediaType.MANGA).search(query, page);
                    break;
                case ApiProviderType.BOOKS:
                    searchResults = await searchBooksWithLocalFallback(container.registries, query, page, advancedFilters);
                    break;
            }

            return {
                ...searchResults,
                data: await enrichSearchResultsWithMembership(container.registries.mediaService, currentUser.id, searchResults.data),
            };
        }),
};
