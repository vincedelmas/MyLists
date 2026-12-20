import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {strictIdSchema} from "@/lib/schemas/common.schema";
import {
    answerWhichCameFirstRoundSchema,
    startWhichCameFirstRunSchema,
} from "@/lib/schemas/mini-games.schema";


export const getWhichCameFirstGame = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const whichCameFirstService = await getContainer().then(c => c.services.whichCameFirst);
        return whichCameFirstService.getGameData(currentUser.id);
    });


export const postStartWhichCameFirstRun = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(startWhichCameFirstRunSchema)
    .handler(async ({ data: { mediaTypes }, context: { currentUser } }) => {
        const whichCameFirstService = await getContainer().then(c => c.services.whichCameFirst);
        whichCameFirstService.startRun(currentUser.id, mediaTypes);
        return { success: true };
    });


export const postAnswerWhichCameFirstRound = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(answerWhichCameFirstRoundSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const result = container.services.whichCameFirst.answerRound(currentUser.id, data.runId, data.roundId, data.selectedSide);

        const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
            type: "wcf-round",
            correct: result.correct,
            runEnded: result.runEnded,
            dateDifferenceDays: result.dateDifferenceDays,
        });

        return { ...result, unlockedAchievements };
    });


export const postAbandonWhichCameFirstRun = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(strictIdSchema)
    .handler(async ({ data: { id }, context: { currentUser } }) => {
        const whichCameFirstService = await getContainer().then(c => c.services.whichCameFirst);
        whichCameFirstService.abandonRun(currentUser.id, id);

        return { success: true };
    });


export const postResetWhichCameFirstStats = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const whichCameFirstService = await getContainer().then(c => c.services.whichCameFirst);
        whichCameFirstService.resetStats(currentUser.id);

        return { success: true };
    });
