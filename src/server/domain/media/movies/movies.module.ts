import {lazy} from "@/server/core/lazy";
import {getTmdbApi} from "@/server/api-providers/api/tmdb.api";
import {createMoviesReads} from "@/server/domain/media/movies/movies.reads";
import {createMoviesMutations} from "@/server/domain/media/movies/movies.mutations";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {createMoviesStatistics} from "@/server/domain/media/movies/movies.statistics";
import {createMediaMonthlyActivity} from "@/server/domain/media/base/base.monthly-activity";
import {createMoviesAchievementCatalog} from "@/server/domain/media/movies/movies.achievements";
import {createMoviesIngestionService, createTmdbMoviesProvider} from "@/server/api-providers/tmdb-movies.provider";


export function createMoviesModule() {
    const definition = moviesServerDefinition;
    const reads = createMoviesReads(definition);
    const mutations = createMoviesMutations(reads, definition);
    const getExternalProvider = lazy(() => createTmdbMoviesProvider(getTmdbApi()));
    const getIngestionService = lazy(() => createMoviesIngestionService(reads, mutations, getExternalProvider()));

    return {
        reads,
        mutations,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMoviesStatistics(definition),
        achievements: createMoviesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
    };
}
