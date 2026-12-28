import {logger} from "@/server/core/logger";
import {MalApi, TmdbApi} from "@/server/api-providers/api";
import {UpsertTvWithDetails} from "@/server/domain/media/tv/tv.types";
import type {TvReads} from "@/server/domain/media/tv/tv.reads";
import type {TvMutations} from "@/server/domain/media/tv/tv.mutations";
import {tmdbTransformer} from "@/server/api-providers/transformers/tmdb.transformer";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createTmdbSearch, TMDB_IDENTITIES} from "@/server/api-providers/tmdb-movies.provider";
import {ExternalMediaProvider, MediaDetailsEnricher} from "@/server/api-providers/interfaces.types";
import {animeServerDefinition, AnimeServerDefinition, SeriesServerDefinition} from "@/server/media-definitions/tv.definition";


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


const createTvRefreshCandidates = (reads: TvReads, provider: ExternalMediaProvider<UpsertTvWithDetails>) => {
    return {
        async getCandidateApiIds() {
            const changedIds = await provider.getChangedIds?.() ?? [];
            return reads.getMediaIdsToBeRefreshed(changedIds.map(Number));
        },
    };
};


export const createTmdbTvProvider = (tmdb: TmdbApi, definition: TvDefinition) => {
    const { identity, ingestion } = definition;

    const transformOptions = {
        maxGenres: ingestion.limits.genres,
        maxActors: ingestion.limits.actors,
        maxWriters: ingestion.limits.writers,
        maxNetworks: ingestion.limits.networks,
        coverDirectory: identity.coverDirectory,
        defaultDuration: ingestion.defaultDuration,
    };

    return {
        search: createTmdbSearch(tmdb),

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
            return tmdbTransformer.transformTvTrends(raw, TMDB_IDENTITIES);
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


export const createSeriesIngestionService = (
    reads: TvReads,
    mutations: TvMutations,
    provider: ExternalMediaProvider<UpsertTvWithDetails>,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: createTvRefreshCandidates(reads, provider),
    });
};


export const createAnimeIngestionService = (
    mal: MalApi,
    reads: TvReads,
    mutations: TvMutations,
    provider: ExternalMediaProvider<UpsertTvWithDetails>,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshPolicy: { concurrency: 10 },
        refreshCandidates: createTvRefreshCandidates(reads, provider),
        enrichers: [
            createAnimeGenresEnricher(mal, animeServerDefinition.ingestion.limits.genres),
        ],
    });
};
