import {logger} from "@/lib/server/core/logger";
import type {TvService} from "@/lib/server/domain/media/tv/tv.service";
import type {TmdbTvProvider} from "@/lib/server/api-providers/tmdb-tv.provider";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import {ApiProviderType, ImportItemStatus, MediaType, Status, TvMediaType} from "@/lib/utils/enums";
import type {MediaIngestionService} from "@/lib/server/api-providers/media-ingestion.service";
import {attachTvSeasonEpisodes, getTvSeasonPosition, getTvSeasonTotals} from "@/lib/utils/media/tv-seasons";
import {filterImportCandidates, matchExternalItems} from "@/lib/server/domain/imports/matchers/external-matcher";
import {tvFinalListInsertSchema, tvImportPayloadSchema} from "@/lib/server/domain/media/tv/tv.types";
import type {ImportItemOutcome, ImportItemsSelect, MatchedImportItem} from "@/lib/types/imports.types";
import {createImportListWriter, createMediaMatcher, type MediaMatcher} from "@/lib/server/domain/imports/matchers/media.matcher";
import {
    internalApiIdMatcher,
    internalNameDateMatcher,
    isSupportedReleaseDate,
    releaseDateMatches
} from "@/lib/server/domain/imports/matchers/internal-matchers";


const TV_MEDIA_TYPES: readonly TvMediaType[] = [MediaType.SERIES, MediaType.ANIME];
const EXTERNAL_BATCH_SIZE = 50;


export const createTvMatcher = (
    mediaType: TvMediaType,
    tvService: TvService,
    tvProvider: Pick<TmdbTvProvider, "search" | "findTvByImdbId">,
    tvIngestion: MediaIngestionService,
) => createMediaMatcher({
    internalMatchers: [
        internalApiIdMatcher(ApiProviderType.TMDB, tvService),
        internalNameDateMatcher(tvService, ApiProviderType.TMDB),
    ],
    externalMatchers: [{
        match: (items) => matchExternalItems({
            items,
            mediaLabel: "TV",
            resultBatchSize: EXTERNAL_BATCH_SIZE,
            resolveItem: async item => {
                if (item.externalApiSource === ApiProviderType.TMDB && item.externalApiId) {
                    return { mediaId: await tvIngestion.storeFromExternal(item.externalApiId, false, true) };
                }

                const imdbId: string | undefined = item.payload.imdbId;
                if (imdbId) {
                    const matches = (await tvProvider.findTvByImdbId(imdbId)).filter(match => match.mediaType === mediaType);
                    if (matches.length === 0) return { statusReason: `No TMDB ${mediaType} found for IMDb ID ${imdbId}` };
                    if (matches.length > 1) return { statusReason: `Multiple TMDB ${mediaType} found for IMDb ID ${imdbId}` };

                    return { mediaId: await tvIngestion.storeFromExternal(matches[0].id, true, true) };
                }

                if (!item.name) return { statusReason: "TV API match not found" };

                const searchResults = await tvProvider.search(item.name, 1, {
                    provider: ApiProviderType.TMDB,
                    mediaType: MediaType.SERIES,
                });
                const candidates = filterImportCandidates(searchResults.data, mediaType, item.releaseDate, item.name);

                if (candidates.length === 0) return { statusReason: "TV API match not found" };
                if (candidates.length > 1) return { statusReason: "TV API match is ambiguous" };

                return { mediaId: await tvIngestion.storeFromExternal(candidates[0].id, true, true) };
            },
        }),
    }],
    listWriter: createTvImportListWriter(tvService),
});


export const createAutoTvMatcher = (
    services: Record<TvMediaType, TvService>,
    tvProvider: Pick<TmdbTvProvider, "search" | "findTvByImdbId" | "classifyTvByApiId">,
    ingestions: Record<TvMediaType, MediaIngestionService>,
): MediaMatcher => {
    const listWriters = {
        [MediaType.SERIES]: createTvImportListWriter(services[MediaType.SERIES]),
        [MediaType.ANIME]: createTvImportListWriter(services[MediaType.ANIME]),
    };

    const flushMatched = async (userId: number, matchedByType: Record<TvMediaType, MatchedImportItem[]>) => {
        const outcomes: ImportItemOutcome[] = [];
        for (const mediaType of TV_MEDIA_TYPES) {
            if (matchedByType[mediaType].length > 0) {
                outcomes.push(...await listWriters[mediaType].addMatchedItems(userId, matchedByType[mediaType]));
            }
        }
        return outcomes;
    };

    const matchInternally = async (items: ImportItemsSelect[]) => {
        const matchedByType: Record<TvMediaType, MatchedImportItem[]> = {
            [MediaType.SERIES]: [],
            [MediaType.ANIME]: [],
        };

        // 1. Local TMDB ID lookup across series & anime
        const apiIdCandidates = items.filter(item => item.externalApiSource === ApiProviderType.TMDB && item.externalApiId);
        let unresolved = items;

        if (apiIdCandidates.length > 0) {
            const uniqueApiIds = [...new Set(apiIdCandidates.map(item => item.externalApiId!))];
            const [seriesRows, animeRows] = await Promise.all([
                services[MediaType.SERIES].findByApiIds(uniqueApiIds),
                services[MediaType.ANIME].findByApiIds(uniqueApiIds),
            ]);
            const seriesByApiId = new Map(seriesRows.map(row => [String(row.apiId), row.id]));
            const animeByApiId = new Map(animeRows.map(row => [String(row.apiId), row.id]));

            const nextUnresolved: ImportItemsSelect[] = [];
            for (const item of unresolved) {
                if (item.externalApiSource === ApiProviderType.TMDB && item.externalApiId) {
                    const seriesId = seriesByApiId.get(item.externalApiId);
                    const animeId = animeByApiId.get(item.externalApiId);
                    if (seriesId && !animeId) {
                        matchedByType[MediaType.SERIES].push({ item, mediaId: seriesId });
                        continue;
                    }
                    if (animeId && !seriesId) {
                        matchedByType[MediaType.ANIME].push({ item, mediaId: animeId });
                        continue;
                    }
                }
                nextUnresolved.push(item);
            }
            unresolved = nextUnresolved;
        }

        // 2. Local name + date lookup across series & anime (only when no ID / imdbId)
        const canMatchByName = (item: ImportItemsSelect) => item.name?.trim()
            && isSupportedReleaseDate(item.releaseDate)
            && !item.payload.imdbId
            && !(item.externalApiSource === ApiProviderType.TMDB && item.externalApiId);

        const nameCandidates = unresolved.filter(canMatchByName);
        if (nameCandidates.length > 0) {
            const uniqueNames = [...new Set(nameCandidates.map(item => item.name!.trim().toLowerCase()))];
            const [seriesRows, animeRows] = await Promise.all([
                services[MediaType.SERIES].findByNames(uniqueNames),
                services[MediaType.ANIME].findByNames(uniqueNames),
            ]);

            const byName = new Map<string, { id: number; releaseDate: string | null; mediaType: TvMediaType }[]>();
            for (const [mediaType, rows] of [[MediaType.SERIES, seriesRows], [MediaType.ANIME, animeRows]] as const) {
                for (const row of rows) {
                    const key = row.name.trim().toLowerCase();
                    const list = byName.get(key) ?? [];
                    list.push({ id: row.id, releaseDate: row.releaseDate, mediaType });
                    byName.set(key, list);
                }
            }

            const nextUnresolved: ImportItemsSelect[] = [];
            for (const item of unresolved) {
                if (!canMatchByName(item)) {
                    nextUnresolved.push(item);
                    continue;
                }

                const matches = (byName.get(item.name!.trim().toLowerCase()) ?? [])
                    .filter(row => releaseDateMatches(row.releaseDate, item.releaseDate!));

                if (matches.length === 1) {
                    matchedByType[matches[0].mediaType].push({ item, mediaId: matches[0].id });
                }
                else {
                    nextUnresolved.push(item);
                }
            }
            unresolved = nextUnresolved;
        }

        return { matchedByType, unresolved };
    };

    const resolveExternalItem = async (
        item: ImportItemsSelect,
    ): Promise<{ mediaType: TvMediaType; mediaId: number } | { statusReason: string }> => {
        if (item.externalApiSource === ApiProviderType.TMDB && item.externalApiId) {
            const mediaType = await tvProvider.classifyTvByApiId(item.externalApiId);
            const mediaId = await ingestions[mediaType].storeFromExternal(item.externalApiId, false, true);
            return { mediaType, mediaId };
        }

        const imdbId: string | undefined = item.payload.imdbId;
        if (imdbId) {
            const matches = await tvProvider.findTvByImdbId(imdbId);
            if (matches.length === 0) return { statusReason: `No TMDB TV show found for IMDb ID ${imdbId}` };
            if (matches.length > 1) return { statusReason: `Multiple TMDB TV shows found for IMDb ID ${imdbId}` };

            const { id, mediaType } = matches[0];
            const mediaId = await ingestions[mediaType].storeFromExternal(id, true, true);
            return { mediaType, mediaId };
        }

        if (!item.name) return { statusReason: "TV API match not found" };

        const searchResults = await tvProvider.search(item.name, 1, {
            provider: ApiProviderType.TMDB,
            mediaType: MediaType.SERIES,
        });
        const candidates = filterImportCandidates(searchResults.data, TV_MEDIA_TYPES, item.releaseDate, item.name);

        if (candidates.length === 0) return { statusReason: "TV API match not found" };
        if (candidates.length > 1) return { statusReason: "TV API match is ambiguous" };

        const mediaType = candidates[0].itemType as TvMediaType;
        const mediaId = await ingestions[mediaType].storeFromExternal(candidates[0].id, true, true);
        return { mediaType, mediaId };
    };

    return {
        async* match(context, items) {
            if (items.length === 0) return;

            const { matchedByType, unresolved } = await matchInternally(items);
            const internalOutcomes = await flushMatched(context.userId, matchedByType);
            if (internalOutcomes.length > 0) {
                yield internalOutcomes;
            }

            let batchSize = 0;
            let matched: Record<TvMediaType, MatchedImportItem[]> = { [MediaType.SERIES]: [], [MediaType.ANIME]: [] };
            let skipped: ImportItemOutcome[] = [];
            let failed: ImportItemOutcome[] = [];

            const flushBatch = async () => {
                const outcomes = [
                    ...await flushMatched(context.userId, matched),
                    ...skipped,
                    ...failed,
                ];
                matched = { [MediaType.SERIES]: [], [MediaType.ANIME]: [] };
                skipped = [];
                failed = [];
                batchSize = 0;
                return outcomes;
            };

            for (const item of unresolved) {
                try {
                    const result = await resolveExternalItem(item);
                    if ("mediaId" in result) {
                        matched[result.mediaType].push({ item, mediaId: result.mediaId });
                    }
                    else {
                        skipped.push({ itemId: item.id, matchedMediaId: null, status: ImportItemStatus.SKIPPED, ...result });
                    }
                }
                catch (error) {
                    if (error instanceof ProviderRequestError && error.details.kind !== "item") {
                        if (batchSize > 0) {
                            const outcomes = await flushBatch();
                            if (outcomes.length > 0) yield outcomes;
                        }
                        throw error;
                    }

                    logger.warn({
                        err: error,
                        itemId: item.id,
                        name: item.name,
                        jobId: item.jobId,
                        mediaType: item.mediaType,
                        imdbId: item.payload.imdbId,
                        releaseDate: item.releaseDate,
                        externalApiId: item.externalApiId,
                        externalApiSource: item.externalApiSource,
                    }, "TV import API resolution failed");
                    failed.push({
                        itemId: item.id,
                        matchedMediaId: null,
                        status: ImportItemStatus.FAILED,
                        statusReason: "API failed for this media",
                    });
                }

                batchSize++;
                if (batchSize >= EXTERNAL_BATCH_SIZE) {
                    const outcomes = await flushBatch();
                    if (outcomes.length > 0) yield outcomes;
                }
            }

            if (batchSize > 0) {
                const outcomes = await flushBatch();
                if (outcomes.length > 0) yield outcomes;
            }
        },
    };
};


export const createTvImportListWriter = (tvService: TvService) => createImportListWriter({
    insertRows: tvService.bulkInsertUserMedia,
    toRow: (userId, { item, mediaId }) => {
        const {
            imdbId: _imdbId,
            rating: fallbackRating,
            seasons: rawSeasons,
            firstWatchProgress: rawProgress,
            ...listData
        } = tvImportPayloadSchema.parse(item.payload);

        const seasons = tvService.getMediaEpsPerSeason(mediaId);
        const totalEpsAvailable = seasons.reduce((sum, season) => sum + season.episodes, 0);
        const firstWatchProgress = rawProgress ?? (listData.status === Status.COMPLETED ? totalEpsAvailable : 0);
        const position = getTvSeasonPosition(firstWatchProgress, seasons);

        const completeStates = rawSeasons
            ? (() => {
                const existing = new Set(rawSeasons.map(s => s.season));
                return [
                    ...rawSeasons,
                    ...seasons.filter(s => !existing.has(s.season)).map(s => ({ season: s.season, redo: 0, rating: null })),
                ];
            })()
            : seasons.map((season) => {
                const applyRating = fallbackRating != null
                    && listData.status !== Status.PLANNED
                    && (firstWatchProgress === 0 || season.season <= position.season);

                return {
                    redo: 0,
                    season: season.season,
                    rating: applyRating ? fallbackRating : null,
                };
            });

        const totals = getTvSeasonTotals(attachTvSeasonEpisodes(completeStates, seasons));

        return tvFinalListInsertSchema.parse({
            userId,
            mediaId,
            ...listData,
            redo: totals.redo,
            rating: totals.rating,
            seasons: completeStates,
            currentSeason: position.season,
            currentEpisode: position.episode,
            total: firstWatchProgress + totals.redoEpisodes,
        });
    },
});
