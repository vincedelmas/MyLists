import {querySchema} from "@/shared/schemas/common.schema";
import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {navbarSearchSchema} from "@/shared/schemas/search.schema";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import * as accountReads from "@/server/domain/account/account.reads";
import * as profileReads from "@/server/domain/profile/profile.reads";
import {getActiveMediaTypes} from "@/shared/utils/media/list-activation";
import * as commandPaletteReads from "@/server/domain/search/command-palette.reads";
import {enrichSearchResultsWithMembership} from "@/server/domain/search/media-search";
import {getMediaModule, getMediaModuleForProvider} from "@/server/domain/media/media.registries";
import {authedProcedure, mediaPublicProcedure, publicProcedure} from "@/server/rpc/procedures";
import {IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY, ONE_DAY_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";


export const searchRouter = {
    commandPalette: authedProcedure
        .input(querySchema)
        .handler(({ input: { query }, context: { currentUser } }) => {
            if (query.length < 2) {
                return { media: [], follows: [], collections: [], dynamicLists: [] };
            }
            const settings = accountReads.getMinimalUserSettings(currentUser.id);
            const activeMediaTypes = getActiveMediaTypes(settings);

            return commandPaletteReads.searchCommandPalette(currentUser.id, activeMediaTypes, query);
        }),

    gameAdvancedOptions: publicProcedure.handler(() => {
        const gameProvider = getMediaModule(MediaType.GAMES).getExternalProvider();

        return getCacheManager().wrap(
            IGDB_ADVANCED_SEARCH_OPTIONS_CACHE_KEY,
            () => gameProvider.getAdvancedOptions(),
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    }),

    query: mediaPublicProcedure
        .input(navbarSearchSchema)
        .handler(async ({ input: { query, page, apiProvider, advancedFilters }, context: { currentUser }, errors }) => {
            if (query === "" && !advancedFilters) {
                return { hasNextPage: false, data: [] };
            }

            if (apiProvider === ApiProviderType.USERS) {
                return profileReads.searchUsers(query, page, currentUser?.id);
            }

            if (!currentUser) {
                throw errors.AUTH_REQUIRED({ message: "Log-in or register to search for media." });
            }

            const searchResults = await getMediaModuleForProvider(apiProvider).searchCatalog(query, page, advancedFilters);

            return {
                ...searchResults,
                data: enrichSearchResultsWithMembership(currentUser.id, searchResults.data),
            };
        }),
};
