import * as wcfReads from "@/server/domain/which-came-first/wcf.reads";
import * as wcfMutations from "@/server/domain/which-came-first/wcf.mutations";
import type {MediaType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {withTransaction} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";


type ActiveRun = NonNullable<ReturnType<typeof wcfReads.getActiveRun>>;


const getMedia = (mediaType: MediaType, mediaId: number) => {
    const mediaDetails = getMediaModule(mediaType).service.findById(mediaId);
    if (!mediaDetails) return undefined;

    return {
        mediaId,
        mediaType,
        name: mediaDetails.name,
        imageCover: mediaDetails.imageCover,
    };
};


const serializeActiveRun = (activeRun: ActiveRun) => {
    const difficulty = wcfReads.getGameDifficulty(activeRun.score + 1);
    let activeRound = wcfReads.getActiveRound(activeRun.id) ?? wcfMutations.createNextRound(activeRun);

    let [leftMedia, rightMedia] = [
        getMedia(activeRound.leftMediaType, activeRound.leftMediaId),
        getMedia(activeRound.rightMediaType, activeRound.rightMediaId),
    ];

    if (!leftMedia || !rightMedia) {
        wcfMutations.deleteOpenRound(activeRound.id);
        activeRound = wcfMutations.createNextRound(activeRun);

        [leftMedia, rightMedia] = [
            getMedia(activeRound.leftMediaType, activeRound.leftMediaId),
            getMedia(activeRound.rightMediaType, activeRound.rightMediaId),
        ];
    }

    if (!leftMedia || !rightMedia) {
        throw rpcErrors.BAD_REQUEST({ message: "Unable to create a playable round." });
    }

    return {
        id: activeRun.id,
        score: activeRun.score,
        selectedMediaTypes: activeRun.selectedMediaTypes,
        round: {
            left: leftMedia,
            right: rightMedia,
            id: activeRound.id,
            number: activeRun.score + 1,
            difficulty: difficulty.label,
        },
    };
};


export const getGameData = (userId: number) => {
    let poolCounts = wcfReads.countPool();
    if (wcfReads.countPoolMedia(poolCounts) < 2) {
        poolCounts = withTransaction(() => {
            const current = wcfReads.countPool();
            return wcfReads.countPoolMedia(current) < 2 ? wcfMutations.curatePool() : current;
        });
    }

    if (wcfReads.countPoolMedia(poolCounts) < 2) {
        throw rpcErrors.BAD_REQUEST({ message: "Not enough media found to create a Which Came First game." });
    }

    const activeRun = wcfReads.getActiveRun(userId);
    const leaderboard = wcfReads.getLeaderboard(userId);
    const { highestRound, ...stats } = wcfReads.getStats(userId);

    let serializedActiveRun = null;
    if (activeRun) {
        const activeRound = wcfReads.getActiveRound(activeRun.id);
        const leftMedia = activeRound ? getMedia(activeRound.leftMediaType, activeRound.leftMediaId) : undefined;
        const rightMedia = activeRound ? getMedia(activeRound.rightMediaType, activeRound.rightMediaId) : undefined;
        serializedActiveRun = activeRound && leftMedia && rightMedia
            ? {
                id: activeRun.id,
                score: activeRun.score,
                selectedMediaTypes: activeRun.selectedMediaTypes,
                round: {
                    left: leftMedia,
                    right: rightMedia,
                    id: activeRound.id,
                    number: activeRun.score + 1,
                    difficulty: wcfReads.getGameDifficulty(activeRun.score + 1).label,
                },
            }
            : withTransaction(() => serializeActiveRun(activeRun));
    }

    return {
        leaderboard,
        activeRun: serializedActiveRun,
        stats: {
            ...stats,
            highestTier: highestRound > 0 ? wcfReads.getGameDifficulty(highestRound).tier : 0,
            accuracy: stats.totalAnswers > 0 ? (stats.correctAnswers / stats.totalAnswers) * 100 : 0,
        },
    };
};
