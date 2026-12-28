import {lazy} from "@/server/core/lazy";
import {getTmdbApi} from "@/server/api-providers/api";
import {createMoviesService} from "@/server/domain/media/movies/movies.service";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {createMoviesRepository} from "@/server/domain/media/movies/movies.repository";
import {createMoviesStatistics} from "@/server/domain/media/movies/movies.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createMoviesAchievementCatalog} from "@/server/domain/media/movies/movies.achievements";
import {createMoviesIngestionService, createTmdbMoviesProvider} from "@/server/api-providers/tmdb-movies.provider";


export function createMoviesModule() {
    const definition = moviesServerDefinition;
    const repository = createMoviesRepository(definition);
    const getExternalProvider = lazy(() => createTmdbMoviesProvider(getTmdbApi()));
    const getIngestionService = lazy(() => createMoviesIngestionService(repository, getExternalProvider()));

    return {
        repository,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMoviesStatistics(definition),
        service: createMoviesService(repository, definition),
        achievements: createMoviesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, repository }),
    };
}


export * from "./movies.service";
export * from "./movies.repository";
export * from "./movies.statistics";
