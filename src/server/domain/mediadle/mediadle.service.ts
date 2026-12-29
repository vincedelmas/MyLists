import {MediaType} from "@/shared/utils/enums";
import * as mediadleReads from "@/server/domain/mediadle/mediadle.reads";
import * as mediadleMutations from "@/server/domain/mediadle/mediadle.mutations";
import {withTransaction} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {pixelateImage} from "@/server/domain/mediadle/image-pixelation";


export const getDailyData = async (userId?: number) => {
    let dailyMediadle = mediadleReads.getTodayMoviedle();
    if (!dailyMediadle) {
        dailyMediadle = withTransaction(() => mediadleReads.getTodayMoviedle() ?? mediadleMutations.createDailyMoviedle());
    }

    const selectedMovie = getMediaModule(MediaType.MOVIES).reads.findById(dailyMediadle.mediaId);
    if (!selectedMovie) {
        throw new Error("mediaId for mediadle not found");
    }

    let userData = undefined;
    if (userId) {
        const userStats = mediadleReads.getUserStatsWithAttempts(userId);
        let userProgress = mediadleReads.getUserProgress(userId, dailyMediadle.id);
        if (!userProgress) {
            const mediadleId = dailyMediadle.id;
            userProgress = withTransaction(() =>
                mediadleReads.getUserProgress(userId, mediadleId) ?? mediadleMutations.createUserProgress(userId, mediadleId),
            );
        }

        userData = {
            stats: userStats,
            attempts: userProgress.attempts,
            completed: userProgress.completed,
            succeeded: userProgress.succeeded,
        };
    }

    const currentAttempts = userData ? userData.attempts : 0;
    const isCompleted = userData ? userData.completed : false;

    const pixelationLevel = Math.min(dailyMediadle.pixelationLevels, currentAttempts + 1);
    const pixelatedCover = isCompleted ? null : await pixelateImage(selectedMovie.imageCover, pixelationLevel);

    const result = isCompleted
        ? { mediaId: dailyMediadle.mediaId, nonPixelatedCover: selectedMovie.imageCover }
        : null;

    return {
        result,
        userData,
        pixelatedCover,
        mediadleId: dailyMediadle.id,
        maxAttempts: dailyMediadle.pixelationLevels,
    };
};
