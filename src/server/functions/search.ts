import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {FormattedError} from "@/shared/utils/error-classes";
import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {ProviderSearchResults} from "@/shared/types/provider.types";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import {requiredAuthMiddleware} from "@/server/middlewares/authentication";
import {optionalMediaAuthMiddleware} from "@/server/middlewares/media-authentication";
import {searchCommandPalette} from "@/server/domain/search/command-palette.repository";
import {querySchema} from "@/shared/schemas/common.schema";
import {navbarSearchSchema} from "@/shared/schemas/search.schema";
import {IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY, ONE_DAY_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";
import {enrichSearchResultsWithMembership, searchBooksWithLocalFallback} from "@/server/domain/search/media-search";


export const getCommandPaletteResults = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(querySchema)
    .handler(async ({ data: { query }, context: { currentUser } }) => {
        if (query.length < 2) {
            return { media: [], follows: [], collections: [], dynamicLists: [] };
        }
        const container = await getContainer();
        const settings = await container.services.account.getMinimalUserSettings(currentUser.id);
        const activeMediaTypes = getActiveMediaTypes(settings);

        return searchCommandPalette(currentUser.id, activeMediaTypes, query);
    });


export const getGameAdvancedSearchOptions = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .handler(async () => {
        const container = await getContainer();
        const gameProvider = container.registries.externalProviders.get(MediaType.GAMES);

        return container.cacheManager.wrap(
            IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY,
            () => gameProvider.getAdvancedOptions(),
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    });


export const getSearchResults = createServerFn({ method: "GET" })
    .middleware([optionalMediaAuthMiddleware])
    .validator(navbarSearchSchema)
    .handler(async ({ data: { query, page, apiProvider, advancedFilters }, context: { currentUser } }) => {
        const container = await getContainer();
        const profileService = container.services.profile;
        const providers = container.registries.externalProviders;

        if (query === "" && !advancedFilters) {
            return { hasNextPage: false, data: [] };
        }

        if (apiProvider === ApiProviderType.USERS) {
            return profileService.searchUsers(query, page, currentUser?.id);
        }

        if (!currentUser) {
            throw new FormattedError("Log-in or register to search for media.", {
                statusCode: 401, code: "authentication_required",
            });
        }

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
    });
