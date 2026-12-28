import {pick} from "@/shared/utils/arrays-objects";
import {ApiProviderType} from "@/shared/utils/enums";
import {HltbApi, IgdbApi} from "@/server/api-providers/api";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {GameHltbData, shouldCheckGameHltb} from "@/shared/utils/media/hltb";
import {UpsertGameWithDetails} from "@/server/domain/media/games/games.types";
import type {GamesReads} from "@/server/domain/media/games/games.reads";
import type {GamesMutations} from "@/server/domain/media/games/games.mutations";
import {gamesServerDefinition} from "@/server/media-definitions/games.definition";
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

        async getAdvancedOptions() {
            return igdb.getAdvancedSearchOptions();
        },

        async getDetails(apiId) {
            const raw = await igdb.getGameDetails(apiId);
            return igdbTransformer.transformDetailsResults(raw, transformOptions);
        },

        async getDetailsBatch(apiIds) {
            const rawItems = await igdb.getGamesDetails(apiIds.map(Number));
            const entries = await Promise.all(rawItems.map(async raw => [String(raw.id), await igdbTransformer.transformDetailsResults(raw, transformOptions)] as const));
            return new Map(entries);
        },

        async getTrends() {
            const raw = await igdb.getTrendingGames();
            return igdbTransformer.transformGamesTrends(raw, transformOptions);
        },
    } satisfies ExternalMediaProvider<UpsertGameWithDetails> & {
        findGameIdsBySteamAppIds(steamAppIds: string[]): ReturnType<IgdbApi["findGameIdsBySteamAppIds"]>;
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
        refreshCandidates: {
            getCandidateApiIds: () => reads.getMediaIdsToBeRefreshed(),
        },
        refreshPolicy: {
            chunkSize,
        },
        enrichers: [
            createHltbEnricher(hltbClient),
        ],
    });

    return {
        ...ingestion,

        async checkMissingHltb(mediaId: number): Promise<GameHltbData> {
            const game = reads.findById(mediaId);
            if (!game) throw rpcErrors.NOT_FOUND();

            const current = pick(game, ["hltbMainTime", "hltbMainAndExtraTime", "hltbTotalCompleteTime", "hltbLastCheckedAt"]);
            if (!shouldCheckGameHltb(current)) return current;

            const hltbData = await hltbClient.search(game.name);
            const latestGame = reads.findById(mediaId)!;
            if (!shouldCheckGameHltb(latestGame)) {
                return pick(latestGame, ["hltbMainTime", "hltbMainAndExtraTime", "hltbTotalCompleteTime", "hltbLastCheckedAt"]);
            }

            igdbTransformer.addHLTBDataToMainDetails(hltbData, current);
            mutations.updateHltbData(mediaId, current);

            return current;
        },
    };
};
