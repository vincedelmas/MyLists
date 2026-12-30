import type {GamesReads} from "@/server/domain/media/games/games.reads";
import {ProviderRequestError} from "@/server/api-providers/api/provider-error";
import type {GamesMutations} from "@/server/domain/media/games/games.mutations";
import type {IgdbGamesProvider} from "@/server/api-providers/igdb-games.provider";
import {ApiProviderType, ImportItemStatus, MediaType} from "@/shared/utils/enums";
import {gamesImportPayloadSchema} from "@/server/domain/imports/media-import.schemas";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import type {ImportItemOutcome, ImportItemsSelect, MatchedImportItem} from "@/server/domain/imports/imports.types";
import {
    filterImportCandidates,
    logImportResolutionError,
    matchInternalByApiId,
    matchInternalByNameDate,
    type MediaMatcher,
    parseImportReleaseYear,
    resolveExternalBatches,
    writeMatchedItems,
} from "@/server/domain/imports/media.matcher";


const PROVIDER_BATCH_SIZE = 500;
const STEAM_LOOKUP_BATCH_SIZE = 200;


const skippedOutcome = (item: ImportItemsSelect, statusReason: string): ImportItemOutcome => ({
    statusReason,
    itemId: item.id,
    matchedMediaId: null,
    status: ImportItemStatus.SKIPPED,
});


export const createGamesMatcher = (
    games: { reads: Pick<GamesReads, "findByApiIds" | "findByNames" | "findBySteamApiIds">; mutations: Pick<GamesMutations, "bulkInsertUserMedia"> },
    gamesProvider: Pick<IgdbGamesProvider, "search" | "findGameIdsBySteamAppIds">,
    gamesIngestion: MediaIngestionService,
): MediaMatcher => {
    const writeMatches = (userId: number, matches: MatchedImportItem[]) => {
        return writeMatchedItems(
            userId,
            matches,
            (uid, { item, mediaId }) => {
                const { steamAppId: _steamAppId, ...payload } = gamesImportPayloadSchema.parse(item.payload);
                return { userId: uid, mediaId, ...payload, playtime: payload.playtime ?? 0 };
            },
            games.mutations.bulkInsertUserMedia,
        );
    };

    async function* runChunked<TItem extends ImportItemsSelect>(
        userId: number,
        chunkItems: TItem[],
        batchSize: number,
        resolveChunk: (chunk: TItem[]) => Promise<{ matched: MatchedImportItem[]; skipped: ImportItemOutcome[] }>,
    ) {
        for (let offset = 0; offset < chunkItems.length; offset += batchSize) {
            const chunk = chunkItems.slice(offset, offset + batchSize);
            let result: { matched: MatchedImportItem[]; skipped: ImportItemOutcome[] };
            try {
                result = await resolveChunk(chunk);
            }
            catch (error) {
                if (error instanceof ProviderRequestError && error.details.kind !== "item") throw error;

                yield chunk.map((item): ImportItemOutcome => {
                    logImportResolutionError("Game", item, error);
                    return { itemId: item.id, matchedMediaId: null, status: ImportItemStatus.FAILED, statusReason: "API failed for this media" };
                });

                continue;
            }

            const outcomes = [...writeMatches(userId, result.matched), ...result.skipped];
            if (outcomes.length > 0) yield outcomes;
        }
    }

    return {
        writeMatched(userId, match) {
            const [outcome] = writeMatches(userId, [match]);
            return outcome;
        },

        async* match(context, items) {
            if (items.length === 0) return;

            // 1. Local matching: IGDB ID -> Steam App ID -> Name + Date
            const byApiId = matchInternalByApiId(items, ApiProviderType.IGDB, games.reads);

            const steamMatched: MatchedImportItem[] = [];
            let afterSteam = byApiId.unresolved;
            const steamCandidates = afterSteam.filter(item => typeof item.payload.steamAppId === "string" && item.payload.steamAppId);

            if (steamCandidates.length > 0) {
                const uniqueSteamIds = [...new Set(steamCandidates.map(item => item.payload.steamAppId as string))];
                const bySteamId = new Map<string, number[]>();
                for (const row of games.reads.findBySteamApiIds(uniqueSteamIds)) {
                    if (!row.steamApiId) continue;
                    const ids = bySteamId.get(row.steamApiId) ?? [];
                    ids.push(row.id);
                    bySteamId.set(row.steamApiId, ids);
                }

                const next: ImportItemsSelect[] = [];
                for (const item of afterSteam) {
                    const ids = typeof item.payload.steamAppId === "string" ? bySteamId.get(item.payload.steamAppId) : undefined;
                    if (ids?.length === 1) steamMatched.push({ item, mediaId: ids[0] });
                    else next.push(item);
                }
                afterSteam = next;
            }

            const byName = matchInternalByNameDate(afterSteam, games.reads, ApiProviderType.IGDB);
            const internalOutcomes = writeMatches(context.userId, [...byApiId.matched, ...steamMatched, ...byName.matched]);
            if (internalOutcomes.length > 0) yield internalOutcomes;

            // 2. Partition remaining unresolved items for external resolution
            const igdbItems: (ImportItemsSelect & { externalApiId: string })[] = [];
            const steamItems: (ImportItemsSelect & { payload: { steamAppId: string } })[] = [];
            const nameItems: ImportItemsSelect[] = [];

            for (const item of byName.unresolved) {
                if (item.externalApiSource === ApiProviderType.IGDB && item.externalApiId) {
                    igdbItems.push(item as ImportItemsSelect & { externalApiId: string });
                }
                else if (typeof item.payload.steamAppId === "string" && item.payload.steamAppId) {
                    steamItems.push(item as ImportItemsSelect & { payload: { steamAppId: string } });
                }
                else {
                    nameItems.push(item);
                }
            }

            // 3. Batch-store explicit IGDB IDs
            yield* runChunked(context.userId, igdbItems, PROVIDER_BATCH_SIZE, async (chunk) => {
                const mediaIdByApiId = await gamesIngestion.storeBatchFromExternal(chunk.map(i => i.externalApiId), false);
                const matched: MatchedImportItem[] = [];
                const skipped: ImportItemOutcome[] = [];

                for (const item of chunk) {
                    const mediaId = mediaIdByApiId.get(item.externalApiId);
                    if (mediaId) matched.push({ item, mediaId });
                    else skipped.push(skippedOutcome(item, `No IGDB game found for ID ${item.externalApiId}`));
                }
                return { matched, skipped };
            });

            // 4. Batch-resolve Steam App IDs -> IGDB IDs -> batch-store
            yield* runChunked(context.userId, steamItems, STEAM_LOOKUP_BATCH_SIZE, async (chunk) => {
                const gameIdsBySteamId = await gamesProvider.findGameIdsBySteamAppIds(chunk.map(i => i.payload.steamAppId));
                const matched: MatchedImportItem[] = [];
                const skipped: ImportItemOutcome[] = [];
                const resolved: { item: ImportItemsSelect; igdbId: string }[] = [];

                for (const item of chunk) {
                    const steamId = item.payload.steamAppId;
                    const candidateIds = gameIdsBySteamId.get(steamId) ?? [];
                    if (candidateIds.length === 1) resolved.push({ item, igdbId: String(candidateIds[0]) });
                    else skipped.push(skippedOutcome(item, candidateIds.length === 0
                        ? `No IGDB game found for Steam App ID ${steamId}`
                        : `Multiple IGDB games found for Steam App ID ${steamId}`));
                }

                if (resolved.length > 0) {
                    const mediaIdByApiId = await gamesIngestion.storeBatchFromExternal(resolved.map(r => r.igdbId), true);
                    for (const { item, igdbId } of resolved) {
                        const mediaId = mediaIdByApiId.get(igdbId);
                        if (mediaId) matched.push({ item, mediaId });
                        else skipped.push(skippedOutcome(item, `No IGDB game found for Steam App ID ${item.payload.steamAppId}`));
                    }
                }
                return { matched, skipped };
            });

            // 5. Fallback IGDB name + date search
            for await (const batch of resolveExternalBatches({
                items: nameItems,
                mediaLabel: "Game",
                resolveItem: async (item) => {
                    if (!item.name) return { statusReason: "Game API match not found" };
                    const releaseYear = parseImportReleaseYear(item.releaseDate);
                    const searchResults = await gamesProvider.search(
                        item.name,
                        1,
                        releaseYear !== undefined
                            ? { provider: ApiProviderType.IGDB, releaseYearFrom: releaseYear, releaseYearTo: releaseYear }
                            : undefined,
                    );
                    const candidates = filterImportCandidates(searchResults.data, MediaType.GAMES, item.releaseDate, item.name);

                    if (candidates.length === 0) return { statusReason: "Game API match not found" };
                    if (candidates.length > 1) return { statusReason: "Game API match is ambiguous" };

                    return { mediaId: await gamesIngestion.storeFromExternal(candidates[0].id, true) };
                },
            })) {
                const outcomes = [...writeMatches(context.userId, batch.matched), ...batch.skipped, ...batch.failed];
                if (outcomes.length > 0) yield outcomes;
            }
        },
    };
};
