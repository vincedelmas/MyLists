import {TmdbApi} from "@/server/api-providers/api";
import {ApiProviderType} from "@/shared/utils/enums";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import {UpsertMovieWithDetails} from "@/server/domain/media/movies/movies.types";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import type {MoviesReads} from "@/server/domain/media/movies/movies.reads";
import type {MoviesMutations} from "@/server/domain/media/movies/movies.mutations";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {animeServerDefinition, seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import {TmdbMediaIdentities, tmdbTransformer} from "@/server/api-providers/transformers/tmdb.transformer";


export const TMDB_IDENTITIES: TmdbMediaIdentities = {
    [moviesServerDefinition.identity.mediaType]: moviesServerDefinition.identity,
    [seriesServerDefinition.identity.mediaType]: seriesServerDefinition.identity,
    [animeServerDefinition.identity.mediaType]: animeServerDefinition.identity,
};


export const createTmdbSearch = (tmdb: TmdbApi) => {
    return async (query: string, page = 1, advancedFilters?: AdvancedSearchFilters) => {
        const filters = advancedFilters?.provider === ApiProviderType.TMDB
            ? advancedFilters
            : undefined;

        const raw = await tmdb.search(query, page, filters);
        return tmdbTransformer.transformSearchResults(raw, TMDB_IDENTITIES);
    };
};


export const createTmdbMoviesProvider = (tmdb: TmdbApi) => {
    const { identity, ingestion } = moviesServerDefinition;

    const transformOptions = {
        maxGenres: ingestion.limits.genres,
        maxActors: ingestion.limits.actors,
        coverDirectory: identity.coverDirectory,
        defaultDuration: ingestion.defaultDuration,
    };

    return ({
        search: createTmdbSearch(tmdb),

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
};


export type TmdbMoviesProvider = ReturnType<typeof createTmdbMoviesProvider>;


export const createMoviesIngestionService = (
    reads: MoviesReads,
    mutations: MoviesMutations,
    provider: ExternalMediaProvider<UpsertMovieWithDetails>,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: {
            getCandidateApiIds: () => reads.getMediaIdsToBeRefreshed(),
        },
    });
};
