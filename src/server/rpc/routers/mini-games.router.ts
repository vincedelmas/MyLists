import {MediaType} from "@/shared/utils/enums";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as mediadleReads from "@/server/domain/mediadle/mediadle.reads";
import * as wcfService from "@/server/domain/which-came-first/wcf.service";
import {querySchema, strictIdSchema} from "@/shared/schemas/common.schema";
import * as mediadleService from "@/server/domain/mediadle/mediadle.service";
import {authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";
import * as wcfMutations from "@/server/domain/which-came-first/wcf.mutations";
import * as mediadleMutations from "@/server/domain/mediadle/mediadle.mutations";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import {answerWhichCameFirstRoundSchema, startWhichCameFirstRunSchema} from "@/shared/schemas/mini-games.schema";


export const miniGamesRouter = {
    moviedle: {
        getDaily: publicAuthProcedure.handler(({ context: { currentUser } }) => {
            return mediadleService.getDailyData(currentUser?.id);
        }),

        getLeaderboard: publicAuthProcedure.handler(({ context: { currentUser } }) => {
            return mediadleReads.getLeaderboard(currentUser?.id);
        }),

        getSuggestions: authedProcedure
            .input(querySchema)
            .handler(({ input: { query } }) => {
                return getMediaModule(MediaType.MOVIES).service.searchMediadleSuggestion(query);
            }),

        guess: authedProcedure
            .input(querySchema)
            .handler(async ({ input: { query: guess }, context: { currentUser } }) => {
                const result = mediadleMutations.addGuess(currentUser.id, guess);

                const unlockedAchievements = result.completed && result.correct
                    ? await achievementService.evaluateTriggers(currentUser.id, "moviedle")
                    : [];

                return { ...result, unlockedAchievements };
            }),
    },

    whichCameFirst: {
        getGame: authedProcedure.handler(({ context: { currentUser } }) => {
            return wcfService.getGameData(currentUser.id);
        }),

        startRun: authedProcedure
            .input(startWhichCameFirstRunSchema)
            .handler(({ input: { mediaTypes }, context: { currentUser } }) => {
                wcfMutations.startRun(currentUser.id, mediaTypes);
                return { success: true };
            }),

        answerRound: authedProcedure
            .input(answerWhichCameFirstRoundSchema)
            .handler(async ({ input, context: { currentUser } }) => {
                const result = wcfMutations.answerRound(
                    currentUser.id,
                    input.runId,
                    input.roundId,
                    input.selectedSide,
                );

                const unlockedAchievements = await achievementService.evaluateEvent(currentUser.id, {
                    type: "wcf-round",
                    correct: result.correct,
                    runEnded: result.runEnded,
                    dateDifferenceDays: result.dateDifferenceDays,
                });

                return { ...result, unlockedAchievements };
            }),

        abandonRun: authedProcedure
            .input(strictIdSchema)
            .handler(({ input: { id }, context: { currentUser } }) => {
                wcfMutations.abandonRun(currentUser.id, id);
                return { success: true };
            }),

        resetStats: authedProcedure.handler(({ context: { currentUser } }) => {
            wcfMutations.resetStats(currentUser.id);
            return { success: true };
        }),
    },
};
