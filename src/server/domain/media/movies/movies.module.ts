import {lazy} from "@/server/core/lazy";
import {getTmdbApi} from "@/server/api-providers/api/tmdb.api";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {createMoviesReads} from "@/server/domain/media/movies/movies.reads";
import {createMoviesMatcher} from "@/server/domain/media/movies/movies.matcher";
import {createMoviesMutations} from "@/server/domain/media/movies/movies.mutations";
import {moviesServerDefinition} from "@/server/domain/media/movies/movies.definition";
import {createMoviesStatistics} from "@/server/domain/media/movies/movies.statistics";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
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
        definition,
        getExternalProvider,
        getIngestionService,
        mediaType: definition.identity.mediaType,
        statistics: createMoviesStatistics(definition),
        achievements: createMoviesAchievementCatalog(definition),
        monthlyActivity: createMediaMonthlyActivity({ definition, reads }),
        searchCatalog: (query: string, page = 1, advancedFilters?: AdvancedSearchFilters) =>
            getExternalProvider().search(query, page, advancedFilters),
        createImportMatcher: (
            provider = getExternalProvider(),
            ingestion: MediaIngestionService = getIngestionService(),
        ) => createMoviesMatcher({ reads, mutations }, provider, ingestion),
    };
}
