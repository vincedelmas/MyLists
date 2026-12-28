import {eq} from "drizzle-orm";
import {Status, UpdateType} from "@/shared/utils/enums";
import {GameHltbData} from "@/shared/utils/media/hltb";
import {getDbClient} from "@/server/database/async-storage";
import {LogPayload} from "@/shared/types/user-updates.types";
import type {GamesReads} from "@/server/domain/media/games/games.reads";
import {AchievementsPayload, PlaytimePayload, StatusPayload} from "@/shared/types/user-media.types";
import {games, gamesCompanies, gamesGenre, gamesList, gamesPlatforms} from "@/server/database/schema";
import {gamesServerDefinition, GamesServerDefinition} from "@/server/media-definitions/games.definition";
import {Game, GamesList, UpdateGameWithDetails, UpsertGameWithDetails} from "@/server/domain/media/games/games.types";
import {
    createMediaMutations,
    createSimpleUpdateHandler,
    insertMediaRelations,
    replaceMediaRelations,
    updateMediaRecord,
    upsertMediaRecord,
} from "@/server/domain/media/base/media.mutations";


export function createGamesMutations(
    reads: Pick<GamesReads, "findById" | "findUserMedia">,
    definition: GamesServerDefinition = gamesServerDefinition,
) {
    function updateHltbData(mediaId: number, data: GameHltbData) {
        getDbClient()
            .update(games)
            .set(data)
            .where(eq(games.id, mediaId))
            .run();
    }

    function insertUserMedia(userId: number, media: Game, newStatus: Status) {
        const [newMedia] = getDbClient()
            .insert(gamesList)
            .values({
                userId,
                mediaId: media.id,
                status: newStatus,
                playtime: 0,
            })
            .returning()
            .all();

        return newMedia;
    }

    function storeMediaWithDetails({ mediaData, companiesData, platformsData, genresData }: UpsertGameWithDetails) {
        const tx = getDbClient();
        const mediaId = upsertMediaRecord(tx, games, mediaData);

        insertMediaRelations(tx, gamesCompanies, mediaId, companiesData);
        insertMediaRelations(tx, gamesPlatforms, mediaId, platformsData);
        insertMediaRelations(tx, gamesGenre, mediaId, genresData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, companiesData, platformsData, genresData }: UpdateGameWithDetails) {
        const tx = getDbClient();
        const media = updateMediaRecord(tx, games, mediaData);
        if (!media) return false;

        replaceMediaRelations(tx, gamesCompanies, media.id, companiesData);
        replaceMediaRelations(tx, gamesPlatforms, media.id, platformsData);
        replaceMediaRelations(tx, gamesGenre, media.id, genresData);

        return true;
    }

    function updateStatusHandler(currentState: GamesList, payload: StatusPayload, _media: Game): [GamesList, LogPayload] {
        const newState = { ...currentState, status: payload.status };
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        if (payload.status === Status.PLANNED) {
            newState.playtime = 0;
            newState.achievementsTotal = null;
            newState.achievementsUnlocked = null;
        }

        return [newState, logPayload];
    }

    function updatePlaytimeHandler(currentState: GamesList, payload: PlaytimePayload, _media: Game): [GamesList, LogPayload] {
        const newState = { ...currentState, playtime: payload.playtime };
        const logPayload = { oldValue: currentState.playtime, newValue: payload.playtime };

        return [newState, logPayload];
    }

    function updateAchievementsHandler(currentState: GamesList, payload: AchievementsPayload, _media: Game): [GamesList, LogPayload] {
        const newState = {
            ...currentState,
            achievementsTotal: payload.achievementsTotal,
            achievementsUnlocked: payload.achievementsUnlocked,
        };

        return [newState, null];
    }

    const baseMutations = createMediaMutations(definition, reads, {
        insertUserMedia,
        updateMediaWithDetails,
        handlers: {
            [UpdateType.STATUS]: updateStatusHandler,
            [UpdateType.PLAYTIME]: updatePlaytimeHandler,
            [UpdateType.ACHIEVEMENTS]: updateAchievementsHandler,
            [UpdateType.PLATFORM]: createSimpleUpdateHandler("platform"),
        },
    });

    return {
        ...baseMutations,
        updateHltbData,
        storeMediaWithDetails,
        updateMediaWithDetails,
        updateStatusHandler,
        updatePlaytimeHandler,
        updateAchievementsHandler,
    };
}


export type GamesMutations = ReturnType<typeof createGamesMutations>;
