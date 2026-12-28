import {lazy} from "@/server/core/lazy";
import {getHltbApi} from "@/server/api-providers/api/hltb.api";
import {getIgdbApi} from "@/server/api-providers/api/igdb.api";
import {createGamesReads} from "@/server/domain/media/games/games.reads";
import {createGamesMutations} from "@/server/domain/media/games/games.mutations";
import {gamesServerDefinition} from "@/server/media-definitions/games.definition";
import {createGamesStatistics} from "@/server/domain/media/games/games.statistics";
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
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createGamesStatistics(definition),
        achievements: createGamesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
    };
}
