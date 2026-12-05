import {logger} from "@/lib/server/core/logger";
import {ApiProviderType} from "@/lib/utils/enums";
import {TvRepository} from "@/lib/server/domain/media/tv";
import {MalApi, TmdbApi} from "@/lib/server/api-providers/api";
import {UpsertTvWithDetails} from "@/lib/server/domain/media/tv/tv.types";
import {moviesServerDefinition} from "@/lib/media-definitions/movies/movies.definition.server";
import {createMediaIngestionService} from "@/lib/server/api-providers/media-ingestion.service";
import {ExternalMediaProvider, MediaDetailsEnricher} from "@/lib/server/api-providers/interfaces.types";
import {TmdbMediaIdentities, tmdbTransformer} from "@/lib/server/api-providers/transformers/tmdb.transformer";
import {animeServerDefinition, AnimeServerDefinition} from "@/lib/media-definitions/tv/anime/anime.definition.server";
import {seriesServerDefinition, SeriesServerDefinition} from "@/lib/media-definitions/tv/series/series.definition.server";


type TvDefinition = AnimeServerDefinition | SeriesServerDefinition;


const createAnimeGenresEnricher = (mal: MalApi, maxGenres: number): MediaDetailsEnricher<UpsertTvWithDetails> => {
    return async (details, context) => {
        if (context.isBulk) {
            // New imports keep TMDB genres; refreshes preserve the stored anime-specific genres.
            if (context.mode === "store") return details;
            const enriched = { ...details };
            delete enriched.genresData;
            return enriched;
        }

        try {
            const malData = await mal.searchAnimeGenres(details.mediaData.name);

            return {
                ...details,
                genresData: tmdbTransformer.addAnimeSpecificGenres(malData, details.mediaData.name, details.genresData, maxGenres),
            };
        }
        catch (err) {
            logger.warn({ err, animeName: details.mediaData.name }, "Skipping MyAnimeList anime genre enrichment");
            return details;
        }
    };
};


const createTvRefreshCandidates = (repository: TvRepository, provider: ExternalMediaProvider<UpsertTvWithDetails>) => {
    return {
        async getCandidateApiIds() {
            const changedIds = await provider.getChangedIds?.() ?? [];
            return repository.getMediaIdsToBeRefreshed(changedIds.map(Number));
        },
    };
};


const createTmdbTvProvider = (tmdb: TmdbApi, definition: TvDefinition) => {
    const { identity, ingestion } = definition;

    const tmdbIdentities: TmdbMediaIdentities = {
        [moviesServerDefinition.identity.mediaType]: moviesServerDefinition.identity,
        [seriesServerDefinition.identity.mediaType]: seriesServerDefinition.identity,
        [animeServerDefinition.identity.mediaType]: animeServerDefinition.identity,
    };

    const transformOptions = {
        maxGenres: ingestion.limits.genres,
        maxActors: ingestion.limits.actors,
        maxWriters: ingestion.limits.writers,
        maxNetworks: ingestion.limits.networks,
        coverDirectory: identity.coverDirectory,
        defaultDuration: ingestion.defaultDuration,
    };

    return {
        async search(query: string, page = 1, advancedFilters?: Parameters<ExternalMediaProvider<UpsertTvWithDetails>["search"]>[2]) {
            const tmdbFilters = advancedFilters?.provider === ApiProviderType.TMDB
                ? advancedFilters
                : undefined;

            const raw = await tmdb.search(query, page, tmdbFilters);
            return tmdbTransformer.transformSearchResults(raw, tmdbIdentities);
        },

        findTvByImdbId(imdbId: string) {
            return tmdb.findTvByImdbId(imdbId);
        },

        async classifyTvByApiId(apiId: number | string) {
            const raw = await tmdb.getTvDetails(Number(apiId));
            return tmdbTransformer.classifyTmdbTvMediaType(raw);
        },

        async getDetails(apiId) {
            const raw = await tmdb.getTvDetails(Number(apiId));
            return tmdbTransformer.transformTvDetailsResults(raw, transformOptions);
        },

        async getTrends() {
            const raw = await tmdb.getTvTrending();
            return tmdbTransformer.transformTvTrends(raw, tmdbIdentities);
        },

        getChangedIds() {
            return tmdb.getTvChangedIds();
        },
    } satisfies ExternalMediaProvider<UpsertTvWithDetails> & {
        findTvByImdbId(imdbId: string): ReturnType<TmdbApi["findTvByImdbId"]>;
        classifyTvByApiId(apiId: number | string): Promise<ReturnType<typeof tmdbTransformer.classifyTmdbTvMediaType>>;
    };
};


export type TmdbTvProvider = ReturnType<typeof createTmdbTvProvider>;


export const createTmdbSeriesProvider = (tmdb: TmdbApi): TmdbTvProvider => {
    return createTmdbTvProvider(tmdb, seriesServerDefinition);
};


export const createTmdbAnimeProvider = (tmdb: TmdbApi): TmdbTvProvider => {
    return createTmdbTvProvider(tmdb, animeServerDefinition);
};


export const createSeriesIngestionService = (repository: TvRepository, provider: ExternalMediaProvider<UpsertTvWithDetails>) => {
    return createMediaIngestionService({
        provider,
        repository,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: createTvRefreshCandidates(repository, provider),
    });
};


export const createAnimeIngestionService = (mal: MalApi, repository: TvRepository, provider: ExternalMediaProvider<UpsertTvWithDetails>) => {
    return createMediaIngestionService({
        provider,
        repository,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: createTvRefreshCandidates(repository, provider),
        enrichers: [
            createAnimeGenresEnricher(mal, animeServerDefinition.ingestion.limits.genres),
        ],
    });
};
