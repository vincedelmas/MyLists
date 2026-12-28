import * as z from "zod";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {strictIdSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import * as achievementService from "@/server/domain/achievements/achievements.service";
import * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";
import * as monthlyActivityMutations from "@/server/domain/tracking/monthly-activity.mutations";
import {
    addMonthlyActivitySchema,
    bulkHideActivitySchema,
    monthlyActivityMediaSearchSchema,
    monthlyActivitySchema,
    updateMonthlyActivitySchema,
} from "@/shared/schemas/activity.schema";
import {authedProcedure, profileAuthMiddleware, publicAuthProcedure} from "@/server/rpc/procedures";


const userMonthlyActivitySchema = z.intersection(usernameParamSchema, monthlyActivitySchema);


export const activityRouter = {
    getStats: publicAuthProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { user } }) => {
            return monthlyActivityReads.getMonthlyActivityStats(user.id, data);
        }),

    get: publicAuthProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { user, currentUser } }) => {
            return monthlyActivityReads.getMonthlyActivity(user.id, data, currentUser?.id === user.id);
        }),

    getFilters: publicAuthProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { user, currentUser } }) => {
            return monthlyActivityReads.getMonthlyActivityFilterOptions(user.id, data, currentUser?.id === user.id);
        }),

    searchUserMedia: authedProcedure
        .input(monthlyActivityMediaSearchSchema)
        .handler(({ input: { mediaType, query }, context: { currentUser } }) => {
            return getMediaModule(mediaType).monthlyActivity.searchUserMedia(currentUser.id, query.trim(), 20);
        }),

    update: authedProcedure
        .input(updateMonthlyActivitySchema)
        .handler(async ({ input: { activityId, payload }, context: { currentUser } }) => {
            const updated = monthlyActivityMutations.updateMonthlyActivity(currentUser.id, activityId, payload);
            if (!updated) return null;

            const unlockedAchievements = !updated.hidden
                ? await achievementService.evaluateTriggers(currentUser.id, "monthly-activity")
                : [];

            return { ...updated, unlockedAchievements };
        }),

    add: authedProcedure
        .input(addMonthlyActivitySchema)
        .handler(async ({ input, context: { currentUser } }) => {
            monthlyActivityMutations.addMonthlyActivity(currentUser.id, input);
            const unlockedAchievements = await achievementService.evaluateTriggers(currentUser.id, "monthly-activity");

            return { unlockedAchievements };
        }),

    remove: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { currentUser } }) => {
            monthlyActivityMutations.removeFromMonth(currentUser.id, id);
        }),

    bulkHide: authedProcedure
        .input(bulkHideActivitySchema)
        .handler(({ input, context: { currentUser } }) => {
            return monthlyActivityMutations.bulkHideMonthlyActivity(currentUser.id, input);
        }),
};
