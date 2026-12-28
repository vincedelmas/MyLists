import {lazy} from "@/server/core/lazy";
import {getHltbApi, getIgdbApi} from "@/server/api-providers/api";
import {createGamesService} from "@/server/domain/media/games/games.service";
import {gamesServerDefinition} from "@/server/media-definitions/games.definition";
import {createGamesRepository} from "@/server/domain/media/games/games.repository";
import {createGamesStatistics} from "@/server/domain/media/games/games.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createGamesAchievementCatalog} from "@/server/domain/media/games/games.achievements";
import {createGamesIngestionService, createIgdbGamesProvider} from "@/server/api-providers/igdb-games.provider";


export function createGamesModule() {
    const definition = gamesServerDefinition;
    const repository = createGamesRepository(definition);
    const getExternalProvider = lazy(() => createIgdbGamesProvider(getIgdbApi()));
    const getIngestionService = lazy(() => createGamesIngestionService(getHltbApi(), repository, getExternalProvider()));

    return {
        repository,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createGamesStatistics(definition),
        service: createGamesService(repository, definition),
        achievements: createGamesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
    };
}


export * from "./games.service";
export * from "./games.repository";
export * from "./games.statistics";
