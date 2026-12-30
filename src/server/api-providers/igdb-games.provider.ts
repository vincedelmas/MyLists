import {pick} from "@/shared/utils/arrays-objects";
import {ApiProviderType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {HltbApi} from "@/server/api-providers/api/hltb.api";
import type {IgdbApi} from "@/server/api-providers/api/igdb.api";
import type {GamesReads} from "@/server/domain/media/games/games.reads";
import {GameHltbData, shouldCheckGameHltb} from "@/shared/utils/media/hltb";
import {UpsertGameWithDetails} from "@/server/domain/media/games/games.types";
import type {GamesMutations} from "@/server/domain/media/games/games.mutations";
import {gamesServerDefinition} from "@/server/domain/media/games/games.definition";
import {igdbTransformer} from "@/server/api-providers/transformers/igdb.transformer";
import {createMediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {ExternalMediaProvider, MediaDetailsEnricher} from "@/server/api-providers/interfaces.types";


const createHltbEnricher = (hltbClient: HltbApi): MediaDetailsEnricher<UpsertGameWithDetails> => {
    return async (details, context) => {
        if (context.isBulk || context.mode === "store") return details;

        const hltbData = await hltbClient.search(details.mediaData.name);

        return {
            ...details,
            mediaData: igdbTransformer.addHLTBDataToMainDetails(hltbData, details.mediaData),
        };
    }
};


export const createIgdbGamesProvider = (igdb: IgdbApi) => {
    const transformOptions = {
        ...gamesServerDefinition.identity,
        maxGenres: gamesServerDefinition.ingestion.limits.genres,
    };

    return {
        async search(query: string, page = 1, advancedFilters?: Parameters<ExternalMediaProvider<UpsertGameWithDetails>["search"]>[2]) {
            const gameFilters = advancedFilters?.provider === ApiProviderType.IGDB
                ? advancedFilters
                : undefined;

            const raw = await igdb.search(query, page, gameFilters);
            return igdbTransformer.transformSearchResults(raw, transformOptions);
        },

        findGameIdsBySteamAppIds(steamAppIds: string[]) {
            return igdb.findGameIdsBySteamAppIds(steamAppIds);
        },

        getAdvancedOptions() {
            return igdb.getAdvancedSearchOptions();
        },

        async getDetails(apiId: number | string) {
            const raw = await igdb.getGameDetails(apiId);
            return igdbTransformer.transformDetailsResults(raw, transformOptions);
        },

        async getDetailsBatch(apiIds: (number | string)[]) {
            const rawItems = await igdb.getGamesDetails(apiIds.map(Number));
            const entries = await Promise.all(rawItems.map(async raw => [String(raw.id), await igdbTransformer.transformDetailsResults(raw, transformOptions)] as const));
            return new Map(entries);
        },

        async getTrends() {
            const raw = await igdb.getTrendingGames();
            return igdbTransformer.transformGamesTrends(raw, transformOptions);
        },
    };
};


export type IgdbGamesProvider = ReturnType<typeof createIgdbGamesProvider>;


export const createGamesIngestionService = (
    hltbClient: HltbApi,
    reads: GamesReads,
    mutations: GamesMutations,
    provider: ExternalMediaProvider<UpsertGameWithDetails>,
) => {
    const { chunkSize } = gamesServerDefinition.ingestion.refresh;

    const ingestion = createMediaIngestionService({
        reads,
        mutations,
        provider,
        getRefreshCandidates: () => reads.getMediaIdsToBeRefreshed(),
        refreshPolicy: {
            chunkSize,
        },
        enrichers: [
            createHltbEnricher(hltbClient),
        ],
    });

    const inFlightHltbChecks = new Map<number, Promise<GameHltbData>>();

    return {
        ...ingestion,

        async checkMissingHltb(mediaId: number): Promise<GameHltbData> {
            const existingCheck = inFlightHltbChecks.get(mediaId);
            if (existingCheck) return existingCheck;

            const game = reads.findById(mediaId);
            if (!game) throw rpcErrors.NOT_FOUND();

            const current = pick(game, ["hltbMainTime", "hltbMainAndExtraTime", "hltbTotalCompleteTime", "hltbLastCheckedAt"]);
            if (!shouldCheckGameHltb(current)) return current;

            const checkPromise = (async () => {
                const hltbData = await hltbClient.search(game.name);
                const latestGame = reads.findById(mediaId)!;
                if (!shouldCheckGameHltb(latestGame)) {
                    return pick(latestGame, ["hltbMainTime", "hltbMainAndExtraTime", "hltbTotalCompleteTime", "hltbLastCheckedAt"]);
                }

                igdbTransformer.addHLTBDataToMainDetails(hltbData, current);
                mutations.updateHltbData(mediaId, current);

                return current;
            })().finally(() => {
                inFlightHltbChecks.delete(mediaId);
            });

            inFlightHltbChecks.set(mediaId, checkPromise);
            return checkPromise;
        },
    };
};
