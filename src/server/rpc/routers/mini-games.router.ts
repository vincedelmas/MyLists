import {MediaType} from "@/shared/utils/enums";
import {querySchema, strictIdSchema} from "@/shared/schemas/common.schema";
import {answerWhichCameFirstRoundSchema, startWhichCameFirstRunSchema} from "@/shared/schemas/mini-games.schema";
import {authedProcedure, publicAuthProcedure} from "@/server/rpc/procedures";


export const miniGamesRouter = {
    moviedle: {
        getDaily: publicAuthProcedure.handler(({ context: { container, currentUser } }) => {
            const moviesService = container.registries.mediaService.get(MediaType.MOVIES);
            return container.services.mediadle.getDailyMediadleData(moviesService, currentUser?.id);
        }),

        getLeaderboard: publicAuthProcedure.handler(({ context: { container, currentUser } }) => {
            return container.services.mediadle.getLeaderboard(currentUser?.id);
        }),

        getSuggestions: authedProcedure
            .input(querySchema)
            .handler(({ input: { query }, context: { container } }) => {
                return container.registries.mediaService.get(MediaType.MOVIES).searchMediadleSuggestion(query);
            }),

        guess: authedProcedure
            .input(querySchema)
            .handler(async ({ input: { query: guess }, context: { container, currentUser } }) => {
                const moviesService = container.registries.mediaService.get(MediaType.MOVIES);
                const result = container.services.mediadle.addMediadleGuess(currentUser.id, guess, moviesService);

                const unlockedAchievements = result.completed && result.correct
                    ? await container.services.achievements.evaluateTriggers(currentUser.id, "moviedle")
                    : [];

                return { ...result, unlockedAchievements };
            }),
    },

    whichCameFirst: {
        getGame: authedProcedure.handler(({ context: { container, currentUser } }) => {
            return container.services.whichCameFirst.getGameData(currentUser.id);
        }),

        startRun: authedProcedure
            .input(startWhichCameFirstRunSchema)
            .handler(({ input: { mediaTypes }, context: { container, currentUser } }) => {
                container.services.whichCameFirst.startRun(currentUser.id, mediaTypes);
                return { success: true };
            }),

        answerRound: authedProcedure
            .input(answerWhichCameFirstRoundSchema)
            .handler(async ({ input, context: { container, currentUser } }) => {
                const result = container.services.whichCameFirst.answerRound(
                    currentUser.id,
                    input.runId,
                    input.roundId,
                    input.selectedSide,
                );

                const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                    type: "wcf-round",
                    correct: result.correct,
                    runEnded: result.runEnded,
                    dateDifferenceDays: result.dateDifferenceDays,
                });

                return { ...result, unlockedAchievements };
            }),

        abandonRun: authedProcedure
            .input(strictIdSchema)
            .handler(({ input: { id }, context: { container, currentUser } }) => {
                container.services.whichCameFirst.abandonRun(currentUser.id, id);
                return { success: true };
            }),

        resetStats: authedProcedure.handler(({ context: { container, currentUser } }) => {
            container.services.whichCameFirst.resetStats(currentUser.id);
            return { success: true };
        }),
    },
};
