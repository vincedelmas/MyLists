import * as z from "zod";
import {strictIdSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {
    addMonthlyActivitySchema,
    bulkHideActivitySchema,
    monthlyActivityMediaSearchSchema,
    monthlyActivitySchema,
    updateMonthlyActivitySchema,
} from "@/shared/schemas/activity.schema";
import {authedProcedure, mediaPublicProcedure, profileAuthMiddleware} from "@/server/rpc/procedures";


const userMonthlyActivitySchema = z.intersection(usernameParamSchema, monthlyActivitySchema);


export const activityRouter = {
    getStats: mediaPublicProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { container, user } }) => {
            return container.services.activity.getMonthlyActivityStats(user.id, data);
        }),

    get: mediaPublicProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { container, user, currentUser } }) => {
            return container.services.activity.getMonthlyActivity(user.id, data, currentUser?.id === user.id);
        }),

    getFilters: mediaPublicProcedure
        .input(userMonthlyActivitySchema)
        .use(profileAuthMiddleware)
        .handler(({ input: { username: _username, ...data }, context: { container, user, currentUser } }) => {
            return container.services.activity.getMonthlyActivityFilterOptions(user.id, data, currentUser?.id === user.id);
        }),

    searchUserMedia: authedProcedure
        .input(monthlyActivityMediaSearchSchema)
        .handler(({ input: { mediaType, query }, context: { container, currentUser } }) => {
            return container.registries.mediaMonthlyActivity.get(mediaType).searchUserMedia(currentUser.id, query.trim(), 20);
        }),

    update: authedProcedure
        .input(updateMonthlyActivitySchema)
        .handler(async ({ input: { activityId, payload }, context: { container, currentUser } }) => {
            const updated = container.services.activity.updateMonthlyActivity(currentUser.id, activityId, payload);
            if (!updated) return null;

            const unlockedAchievements = !updated.hidden
                ? await container.services.achievements.evaluateTriggers(currentUser.id, "monthly-activity")
                : [];

            return { ...updated, unlockedAchievements };
        }),

    add: authedProcedure
        .input(addMonthlyActivitySchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            container.services.activity.addMonthlyActivity(currentUser.id, input);
            const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "monthly-activity");

            return { unlockedAchievements };
        }),

    remove: authedProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container, currentUser } }) => {
            container.services.activity.removeFromMonth(currentUser.id, id);
        }),

    bulkHide: authedProcedure
        .input(bulkHideActivitySchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.services.activity.bulkHideMonthlyActivity(currentUser.id, input);
        }),
};
