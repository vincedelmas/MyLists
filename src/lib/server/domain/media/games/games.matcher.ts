import {logger} from "@/lib/server/core/logger";
import {ApiProviderType, ImportItemStatus, MediaType} from "@/lib/utils/enums";
import type {GamesService} from "@/lib/server/domain/media/games/games.service";
import type {IgdbGamesProvider} from "@/lib/server/api-providers/igdb-games.provider";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import type {MediaIngestionService} from "@/lib/server/api-providers/media-ingestion.service";
import {filterImportCandidates, matchExternalItems} from "@/lib/server/domain/imports/matchers/external-matcher";
import {gamesFinalListInsertSchema, gamesImportPayloadSchema} from "@/lib/server/domain/media/games/games.types";
import {internalApiIdMatcher, internalNameDateMatcher} from "@/lib/server/domain/imports/matchers/internal-matchers";
import type {ExternalResolverResult, ImportItemsSelect, MatchedImportItem} from "@/lib/types/imports.types";
import {
    createImportListWriter,
    createMediaMatcher,
    type ExternalMediaMatcher,
    type InternalMediaMatcher
} from "@/lib/server/domain/imports/matchers/media.matcher";


const PROVIDER_BATCH_SIZE = 500;
const GAME_API_RES_FAILED_REASON = "API failed for this media";


const internalSteamApiIdMatcher = (gamesService: Pick<GamesService, "findBySteamApiIds">): InternalMediaMatcher => ({
    async match(items: ImportItemsSelect[]) {
        const candidates = items.filter(item =>
            !(item.externalApiSource === ApiProviderType.IGDB && item.externalApiId)
            && typeof item.payload.steamAppId === "string"
            && item.payload.steamAppId.length > 0,
        );

        if (candidates.length === 0) {
            return { matched: [], unresolved: items };
        }

        const uniqueSteamIds = [...new Set(candidates.map(item => item.payload.steamAppId as string))];
        const rows = await gamesService.findBySteamApiIds(uniqueSteamIds);
        const mediaIdsBySteamId = new Map<string, number[]>();

        for (const row of rows) {
            if (!row.steamApiId) continue;
            const list = mediaIdsBySteamId.get(row.steamApiId) ?? [];
            list.push(row.id);
            mediaIdsBySteamId.set(row.steamApiId, list);
        }

        const matched: MatchedImportItem[] = [];
        const unresolved: ImportItemsSelect[] = [];

        for (const item of items) {
            const steamAppId = !(item.externalApiSource === ApiProviderType.IGDB && item.externalApiId)
                ? (item.payload.steamAppId as string | undefined)
                : undefined;
            const ids = steamAppId ? mediaIdsBySteamId.get(steamAppId) : undefined;

            if (ids?.length === 1) matched.push({ item, mediaId: ids[0] });
            else unresolved.push(item);
        }

        return { matched, unresolved };
    },
});


export const createGamesMatcher = (
    gamesService: GamesService,
    gamesProvider: Pick<IgdbGamesProvider, "search" | "findGameIdsBySteamAppIds">,
    gamesIngestion: MediaIngestionService,
) => {
    return createMediaMatcher({
        internalMatchers: [
            internalApiIdMatcher(ApiProviderType.IGDB, gamesService),
            internalSteamApiIdMatcher(gamesService),
            internalNameDateMatcher(gamesService, ApiProviderType.IGDB),
        ],
        externalMatchers: [
            new ExternalIGDBGamesMatcher(gamesProvider, gamesIngestion),
            {
                match: (items) => matchExternalItems({
                    items,
                    mediaLabel: "Game",
                    resultBatchSize: 50,
                    resolveItem: async item => {
                        if (!item.name) return { statusReason: "Game API match not found" };

                        const searchResults = await gamesProvider.search(item.name);
                        const candidates = filterImportCandidates(searchResults.data, MediaType.GAMES, item.releaseDate, item.name);

                        if (candidates.length === 0) return { statusReason: "Game API match not found" };
                        if (candidates.length > 1) return { statusReason: "Game API match is ambiguous" };

                        return { mediaId: await gamesIngestion.storeFromExternal(candidates[0].id, true) };
                    },
                }),
            },
        ],
        listWriter: createImportListWriter({
            insertRows: gamesService.bulkInsertUserMedia,
            toRow: (userId, { item, mediaId }) => {
                const { steamAppId: _steamAppId, ...payload } = gamesImportPayloadSchema.parse(item.payload);
                return gamesFinalListInsertSchema.parse({ userId, mediaId, ...payload, playtime: payload.playtime ?? 0 });
            },
        }),
    });
};


class ExternalIGDBGamesMatcher implements ExternalMediaMatcher {
    constructor(
        private gamesProvider: Pick<IgdbGamesProvider, "findGameIdsBySteamAppIds">,
        private gamesIngestion: MediaIngestionService,
        private resultBatchSize = 50,
    ) {
    }

    async* match(items: ImportItemsSelect[]) {
        let batch = this._createEmptyBatch();

        const igdbItems: (ImportItemsSelect & { externalApiId: string })[] = [];
        const steamItems: (ImportItemsSelect & { payload: { steamAppId: string } })[] = [];

        for (const item of items) {
            if (this._hasIgdbExternalId(item)) {
                igdbItems.push(item);
            }
            else if (typeof item.payload.steamAppId === "string" && item.payload.steamAppId.length > 0) {
                steamItems.push(item as ImportItemsSelect & { payload: { steamAppId: string } });
            }
            else {
                batch.unresolved.push(item);
                if (this._shouldFlush(batch)) {
                    yield batch;
                    batch = this._createEmptyBatch();
                }
            }
        }

        // 1. Batch-store items with explicit IGDB IDs
        for (let offset = 0; offset < igdbItems.length; offset += PROVIDER_BATCH_SIZE) {
            const chunk = igdbItems.slice(offset, offset + PROVIDER_BATCH_SIZE);
            const chunkedApiIds = chunk.map((item) => item.externalApiId);

            try {
                const mediaIdByApiId = await this.gamesIngestion.storeBatchFromExternal(chunkedApiIds, false);
                for (const item of chunk) {
                    const mediaId = mediaIdByApiId.get(item.externalApiId);
                    if (mediaId) batch.matched.push({ item, mediaId });
                    else batch.skipped.push({
                        itemId: item.id,
                        matchedMediaId: null,
                        status: ImportItemStatus.SKIPPED,
                        statusReason: `No IGDB game found for ID ${item.externalApiId}`,
                    });

                    if (this._shouldFlush(batch)) {
                        yield batch;
                        batch = this._createEmptyBatch();
                    }
                }
            }
            catch (error) {
                if (error instanceof ProviderRequestError && error.details.kind !== "item") {
                    if (this._hasResults(batch)) yield batch;
                    throw error;
                }
                chunk.forEach((item) => {
                    this._logResolutionError(item, error);
                    batch.failed.push(this._createFailedOutcome(item));
                });
                yield batch;
                batch = this._createEmptyBatch();
            }
        }

        // 2. Batch-resolve Steam App IDs -> IGDB IDs -> batch store
        for (let offset = 0; offset < steamItems.length; offset += PROVIDER_BATCH_SIZE) {
            const chunk = steamItems.slice(offset, offset + PROVIDER_BATCH_SIZE);
            const chunkedSteamIds = chunk.map((item) => item.payload.steamAppId);

            try {
                const gameIdsBySteamId = await this.gamesProvider.findGameIdsBySteamAppIds(chunkedSteamIds);
                const resolvedItems: { item: ImportItemsSelect; igdbId: string }[] = [];

                for (const item of chunk) {
                    const steamAppId = item.payload.steamAppId;
                    const candidateIds = gameIdsBySteamId.get(steamAppId) ?? [];

                    if (candidateIds.length === 1) {
                        resolvedItems.push({ item, igdbId: String(candidateIds[0]) });
                    }
                    else {
                        batch.skipped.push({
                            itemId: item.id,
                            matchedMediaId: null,
                            status: ImportItemStatus.SKIPPED,
                            statusReason: candidateIds.length === 0
                                ? `No IGDB game found for Steam App ID ${steamAppId}`
                                : `Multiple IGDB games found for Steam App ID ${steamAppId}`,
                        });

                        if (this._shouldFlush(batch)) {
                            yield batch;
                            batch = this._createEmptyBatch();
                        }
                    }
                }

                if (resolvedItems.length > 0) {
                    const mediaIdByApiId = await this.gamesIngestion.storeBatchFromExternal(
                        resolvedItems.map(entry => entry.igdbId),
                        true,
                    );

                    for (const { item, igdbId } of resolvedItems) {
                        const mediaId = mediaIdByApiId.get(igdbId);
                        if (mediaId) batch.matched.push({ item, mediaId });
                        else batch.skipped.push({
                            itemId: item.id,
                            matchedMediaId: null,
                            status: ImportItemStatus.SKIPPED,
                            statusReason: `No IGDB game found for Steam App ID ${item.payload.steamAppId}`,
                        });

                        if (this._shouldFlush(batch)) {
                            yield batch;
                            batch = this._createEmptyBatch();
                        }
                    }
                }
            }
            catch (error) {
                if (error instanceof ProviderRequestError && error.details.kind !== "item") {
                    if (this._hasResults(batch)) yield batch;
                    throw error;
                }
                chunk.forEach((item) => {
                    this._logResolutionError(item, error);
                    batch.failed.push(this._createFailedOutcome(item));
                });
                yield batch;
                batch = this._createEmptyBatch();
            }
        }

        if (this._hasResults(batch)) {
            yield batch;
        }
    }

    private _createEmptyBatch(): ExternalResolverResult {
        return {
            failed: [],
            matched: [],
            skipped: [],
            unresolved: [],
        };
    }

    private _shouldFlush(batch: ExternalResolverResult) {
        return batch.matched.length + batch.failed.length + batch.skipped.length + batch.unresolved.length >= this.resultBatchSize;
    }

    private _hasResults(batch: ExternalResolverResult) {
        return batch.matched.length > 0 || batch.failed.length > 0 || batch.skipped.length > 0 || batch.unresolved.length > 0;
    }

    private _hasIgdbExternalId(item: ImportItemsSelect): item is ImportItemsSelect & { externalApiId: string } {
        return item.externalApiSource === ApiProviderType.IGDB && !!item.externalApiId;
    }

    private _createFailedOutcome(item: ImportItemsSelect) {
        return {
            itemId: item.id,
            matchedMediaId: null,
            status: ImportItemStatus.FAILED,
            statusReason: GAME_API_RES_FAILED_REASON,
        };
    }

    private _logResolutionError(item: ImportItemsSelect, error: unknown) {
        logger.warn({
            err: error,
            itemId: item.id,
            name: item.name,
            jobId: item.jobId,
            releaseDate: item.releaseDate,
            steamAppId: item.payload.steamAppId,
            externalApiId: item.externalApiId,
            externalApiSource: item.externalApiSource,
        }, "Game import API resolution failed");
    }
}
