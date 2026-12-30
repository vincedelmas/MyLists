import {logger} from "@/server/core/logger";
import type {MalApi} from "@/server/api-providers/api/mal.api";
import type {TvReads} from "@/server/domain/media/tv/tv.reads";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {coercedPositiveIntFieldSchema} from "@/shared/schemas/common.schema";
import type {TmdbApi} from "@/server/api-providers/api/tmdb.api";
import {UpsertTvWithDetails} from "@/server/domain/media/tv/tv.types";
import type {TvMutations} from "@/server/domain/media/tv/tv.mutations";
import {MediaDetailsEnricher} from "@/server/api-providers/interfaces.types";
import {tmdbTransformer} from "@/server/api-providers/transformers/tmdb.transformer";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createTmdbSearch, TMDB_IDENTITIES} from "@/server/api-providers/tmdb-movies.provider";
import {animeServerDefinition, AnimeServerDefinition, SeriesServerDefinition} from "@/server/domain/media/tv/tv.definition";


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


const createTvRefreshCandidates = (reads: TvReads, provider: TmdbTvProvider) => {
    return async () => {
        const changedIds = await provider.getChangedIds();
        return reads.getMediaIdsToBeRefreshed(changedIds.map(Number));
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
            const parsedId = coercedPositiveIntFieldSchema.safeParse(apiId);
            if (!parsedId.success) throw rpcErrors.BAD_REQUEST({ message: "Invalid external TV ID." });

            const raw = await tmdb.getTvDetails(parsedId.data);
            return tmdbTransformer.classifyTmdbTvMediaType(raw);
        },

        async getDetails(apiId: number | string): Promise<UpsertTvWithDetails> {
            const parsedId = coercedPositiveIntFieldSchema.safeParse(apiId);
            if (!parsedId.success) throw rpcErrors.BAD_REQUEST({ message: "Invalid external TV ID." });

            const raw = await tmdb.getTvDetails(parsedId.data);
            return tmdbTransformer.transformTvDetailsResults(raw, transformOptions);
        },

        async getTrends() {
            const raw = await tmdb.getTvTrending();
            return tmdbTransformer.transformTvTrends(raw, TMDB_IDENTITIES);
        },

        getChangedIds() {
            return tmdb.getTvChangedIds();
        },
    };
};


export type TmdbTvProvider = ReturnType<typeof createTmdbTvProvider>;


export const createSeriesIngestionService = (
    reads: TvReads,
    mutations: TvMutations,
    provider: TmdbTvProvider,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshPolicy: { concurrency: 10 },
        getRefreshCandidates: createTvRefreshCandidates(reads, provider),
    });
};


export const createAnimeIngestionService = (
    mal: MalApi,
    reads: TvReads,
    mutations: TvMutations,
    provider: TmdbTvProvider,
) => {
    return createMediaIngestionService({
        reads,
        mutations,
        provider,
        refreshPolicy: { concurrency: 10 },
        getRefreshCandidates: createTvRefreshCandidates(reads, provider),
        enrichers: [
            createAnimeGenresEnricher(mal, animeServerDefinition.ingestion.limits.genres),
        ],
    });
};
