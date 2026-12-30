import {lazy} from "@/server/core/lazy";
import {getHltbApi} from "@/server/api-providers/api/hltb.api";
import {getIgdbApi} from "@/server/api-providers/api/igdb.api";
import {createGamesReads} from "@/server/domain/media/games/games.reads";
import {createGamesMatcher} from "@/server/domain/media/games/games.matcher";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {createGamesMutations} from "@/server/domain/media/games/games.mutations";
import {gamesServerDefinition} from "@/server/domain/media/games/games.definition";
import {createGamesStatistics} from "@/server/domain/media/games/games.statistics";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createGamesAchievementCatalog} from "@/server/domain/media/games/games.achievements";
import {createGamesIngestionService, createIgdbGamesProvider} from "@/server/api-providers/igdb-games.provider";


export function createGamesModule() {
    const definition = gamesServerDefinition;
    const reads = createGamesReads(definition);
    const mutations = createGamesMutations(reads, definition);
    const getExternalProvider = lazy(() => createIgdbGamesProvider(getIgdbApi()));
    const getIngestionService = lazy(() => createGamesIngestionService(getHltbApi(), reads, mutations, getExternalProvider()));

    return {
        reads,
        mutations,
        definition,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createGamesStatistics(definition),
        achievements: createGamesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
        searchCatalog: (query: string, page = 1, advancedFilters?: AdvancedSearchFilters) =>
            getExternalProvider().search(query, page, advancedFilters),
        createImportMatcher: (
            provider = getExternalProvider(),
            ingestion: MediaIngestionService = getIngestionService(),
        ) => createGamesMatcher({ reads, mutations }, provider, ingestion),
    };
}
