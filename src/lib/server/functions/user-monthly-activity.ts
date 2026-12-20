import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/lib/server/core/container";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {contentAuthorizationMiddleware} from "@/lib/server/middlewares/authorization";
import {
    addMonthlyActivitySchema,
    bulkHideActivitySchema,
    monthlyActivityFilterOptionsSchema,
    monthlyActivityFilterSearchSchema,
    monthlyActivityMediaSearchSchema,
    monthlyActivitySchema,
    monthlyActivityStatsSchema,
    removeMonthlyActivitySchema,
    updateMonthlyActivitySchema,
} from "@/lib/schemas/activity.schema";


export const getMonthlyActivityStats = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(monthlyActivityStatsSchema)
    .handler(async ({ data, context: { user } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        return activityService.getMonthlyActivityStats(user.id, data);
    });


export const getMonthlyActivity = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(monthlyActivitySchema)
    .handler(async ({ data, context: { user, currentUser } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        return activityService.getMonthlyActivity(user.id, data, currentUser?.id === user.id);
    });


export const getMonthlyActivityFilterOptions = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(monthlyActivityFilterOptionsSchema)
    .handler(async ({ data, context: { user, currentUser } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        return activityService.getMonthlyActivityFilterOptions(user.id, data, currentUser?.id === user.id);
    });


export const getMonthlyActivityFilterSearch = createServerFn({ method: "GET" })
    .middleware([contentAuthorizationMiddleware])
    .validator(monthlyActivityFilterSearchSchema)
    .handler(async ({ data, context: { user, currentUser } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        return activityService.searchMonthlyActivityFilters(user.id, data, currentUser?.id === user.id);
    });


export const getMonthlyActivityMediaSearch = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(monthlyActivityMediaSearchSchema)
    .handler(async ({ data: { mediaType, query }, context: { currentUser } }) => {
        const monthlyActivity = await getContainer().then(c => c.registries.mediaMonthlyActivity.get(mediaType));
        return monthlyActivity.searchUserMedia(currentUser.id, query.trim(), 20);
    });


export const postUpdateMonthlyActivity = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(updateMonthlyActivitySchema)
    .handler(async ({ data: { activityId, payload }, context: { currentUser } }) => {
        const container = await getContainer();
        const updated = container.services.activity.updateMonthlyActivity(currentUser.id, activityId, payload);
        if (!updated) return null;

        const unlockedAchievements = !updated.hidden
            ? await container.services.achievements.evaluateTriggers(currentUser.id, "monthly-activity")
            : [];

        return { ...updated, unlockedAchievements };
    });


export const postAddMonthlyActivity = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(addMonthlyActivitySchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        container.services.activity.addMonthlyActivity(currentUser.id, data);
        const unlockedAchievements = await container.services.achievements.evaluateTriggers(currentUser.id, "monthly-activity");

        return { unlockedAchievements };
    });


export const postRemoveMonthlyActivity = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(removeMonthlyActivitySchema)
    .handler(async ({ data: { activityId }, context: { currentUser } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        activityService.removeFromMonth(currentUser.id, activityId);
    });


export const postBulkHideActivity = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(bulkHideActivitySchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const activityService = await getContainer().then(c => c.services.activity);
        return activityService.bulkHideMonthlyActivity(currentUser.id, data);
    });
