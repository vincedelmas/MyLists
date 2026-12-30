import {ApiProviderType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {TmdbApi} from "@/server/api-providers/api/tmdb.api";
import type {AdvancedSearchFilters} from "@/shared/schemas/search.schema";
import type {MoviesReads} from "@/server/domain/media/movies/movies.reads";
import {coercedPositiveIntFieldSchema} from "@/shared/schemas/common.schema";
import {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import {UpsertMovieWithDetails} from "@/server/domain/media/movies/movies.types";
import type {MoviesMutations} from "@/server/domain/media/movies/movies.mutations";
import {moviesServerDefinition} from "@/server/domain/media/movies/movies.definition";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {animeServerDefinition, seriesServerDefinition} from "@/server/domain/media/tv/tv.definition";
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
            const parsedId = coercedPositiveIntFieldSchema.safeParse(apiId);
            if (!parsedId.success) throw rpcErrors.BAD_REQUEST({ message: "Invalid external movie ID." });

            const raw = await tmdb.getMovieDetails(parsedId.data);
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
        getRefreshCandidates: () => reads.getMediaIdsToBeRefreshed(),
    });
};
