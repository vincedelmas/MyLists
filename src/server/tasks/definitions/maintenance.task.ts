import {defineTask} from "@/server/tasks/define-task";
import {curateWCFTask} from "@/server/tasks/definitions/curate-wcf.task";
import {dbMaintenanceTask} from "@/server/tasks/definitions/db-maintenance.task";
import {lockOldMoviesTask} from "@/server/tasks/definitions/lock-old-movies.task";
import {bulkMediaRefreshTask} from "@/server/tasks/definitions/bulk-media-refresh.task";
import {deleteOldImportsTask} from "@/server/tasks/definitions/delete-old-imports.task";
import {computeUsersStatsTask} from "@/server/tasks/definitions/compute-users-stats.task";
import {flushApiMonitoringTask} from "@/server/tasks/definitions/flush-api-monitoring.task";
import {removeAllOrphansMediaTask} from "@/server/tasks/definitions/remove-all-orphans-media.task";
import {calculateAchievementsTask} from "@/server/tasks/definitions/calculate-achievements.task";
import {inactiveAccountDeletionTask} from "@/server/tasks/definitions/inactive-account-deletion.task";
import {precomputePlatformStatsTask} from "@/server/tasks/definitions/precompute-platform-stats.task";
import {removeUnusedMediaCoversTask} from "@/server/tasks/definitions/remove-unused-media-covers.task";
import {deleteNonActivatedUsersTask} from "@/server/tasks/definitions/delete-non-activated-users.task";
import {createMediaNotificationsTask} from "@/server/tasks/definitions/create-media-notifications.task";
import {removeUnusedProfileImagesTask} from "@/server/tasks/definitions/remove-unused-profile-images.task";


export const maintenanceTask = defineTask({
    name: "maintenance" as const,
    description: "Run all daily maintenance tasks in sequence",
    handler: async (ctx, input) => {
        await ctx.step(deleteNonActivatedUsersTask.name, () => deleteNonActivatedUsersTask.handler(ctx, input));
        await ctx.step(inactiveAccountDeletionTask.name, () => inactiveAccountDeletionTask.handler(ctx, input));
        await ctx.step(deleteOldImportsTask.name, () => deleteOldImportsTask.handler(ctx, input));
        await ctx.step(removeAllOrphansMediaTask.name, () => removeAllOrphansMediaTask.handler(ctx, input));
        await Promise.all([
            ctx.step(removeUnusedMediaCoversTask.name, () => removeUnusedMediaCoversTask.handler(ctx, input)),
            ctx.step(removeUnusedProfileImagesTask.name, () => removeUnusedProfileImagesTask.handler(ctx, input)),
        ]);
        await ctx.step(bulkMediaRefreshTask.name, () => bulkMediaRefreshTask.handler(ctx, input));
        await ctx.step(curateWCFTask.name, () => curateWCFTask.handler(ctx, input));
        await ctx.step(createMediaNotificationsTask.name, () => createMediaNotificationsTask.handler(ctx, input));
        await ctx.step(lockOldMoviesTask.name, () => lockOldMoviesTask.handler(ctx, input));
        await ctx.step(computeUsersStatsTask.name, () => computeUsersStatsTask.handler(ctx, input));
        await ctx.step(calculateAchievementsTask.name, () => calculateAchievementsTask.handler(ctx, input));
        await ctx.step(precomputePlatformStatsTask.name, () => precomputePlatformStatsTask.handler(ctx, input));
        await ctx.step(dbMaintenanceTask.name, () => dbMaintenanceTask.handler(ctx, input));
        await ctx.step(flushApiMonitoringTask.name, () => flushApiMonitoringTask.handler(ctx, input));
    },
});
