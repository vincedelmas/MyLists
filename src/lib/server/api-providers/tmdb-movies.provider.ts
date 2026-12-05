import {ApiProviderType} from "@/lib/utils/enums";
import {TmdbApi} from "@/lib/server/api-providers/api";
import {MoviesRepository} from "@/lib/server/domain/media/movies";
import type {AdvancedSearchFilters} from "@/lib/schemas/search.schema";
import {ExternalMediaProvider} from "@/lib/server/api-providers/interfaces.types";
import {UpsertMovieWithDetails} from "@/lib/server/domain/media/movies/movies.types";
import {createMediaIngestionService} from "@/lib/server/api-providers/media-ingestion.service";
import {moviesServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";
import {animeServerDefinition} from "@/lib/media-definitions/tv/anime/anime.definition.server";
import {seriesServerDefinition} from "@/lib/media-definitions/tv/series/series.definition.server";
import {TmdbMediaIdentities, tmdbTransformer} from "@/lib/server/api-providers/transformers/tmdb.transformer";


export const createTmdbMoviesProvider = (tmdb: TmdbApi) => {
    const { identity, ingestion } = moviesServerDefinition;

    const tmdbIdentities: TmdbMediaIdentities = {
        [moviesServerDefinition.identity.mediaType]: moviesServerDefinition.identity,
        [seriesServerDefinition.identity.mediaType]: seriesServerDefinition.identity,
        [animeServerDefinition.identity.mediaType]: animeServerDefinition.identity,
    };

    const transformOptions = {
        maxGenres: ingestion.limits.genres,
        maxActors: ingestion.limits.actors,
        coverDirectory: identity.coverDirectory,
        defaultDuration: ingestion.defaultDuration,
    };

    return ({
        async search(query: string, page = 1, advancedFilters?: AdvancedSearchFilters) {
            const filters = advancedFilters?.provider === ApiProviderType.TMDB
                ? advancedFilters
                : undefined;

            const raw = await tmdb.search(query, page, filters);

            return tmdbTransformer.transformSearchResults(raw, tmdbIdentities);
        },

        findMovieIdsByImdbId(imdbId: string) {
            return tmdb.findMovieIdsByImdbId(imdbId);
        },

        async getDetails(apiId: number | string) {
            const raw = await tmdb.getMovieDetails(Number(apiId));
            return tmdbTransformer.transformMoviesDetailsResults(raw, transformOptions);
        },

        async getTrends() {
            const raw = await tmdb.getMoviesTrending();
            return tmdbTransformer.transformMoviesTrends(raw, identity);
        },
    });
}


export type TmdbMoviesProvider = ReturnType<typeof createTmdbMoviesProvider>;


export const createMoviesIngestionService = (repository: MoviesRepository, provider: ExternalMediaProvider<UpsertMovieWithDetails>) => {
    return createMediaIngestionService({
        provider,
        repository,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: {
            getCandidateApiIds: () => {
                return repository.getMediaIdsToBeRefreshed();
            },
        },
    });
}
