import {z} from "zod";
import {defineTask} from "@/lib/server/tasks/define-task";
import {curateWCFTask} from "@/lib/server/tasks/definitions/curate-wcf.task";
import {dbMaintenanceTask} from "@/lib/server/tasks/definitions/db-maintenance.task";
import {lockOldMoviesTask} from "@/lib/server/tasks/definitions/lock-old-movies.task";
import {bulkMediaRefreshTask} from "@/lib/server/tasks/definitions/bulk-media-refresh.task";
import {deleteOldImportsTask} from "@/lib/server/tasks/definitions/delete-old-imports.task";
import {computeUsersStatsTask} from "@/lib/server/tasks/definitions/compute-users-stats.task";
import {flushApiMonitoringTask} from "@/lib/server/tasks/definitions/flush-api-monitoring.task";
import {removeAllOrphansMediaTask} from "@/lib/server/tasks/definitions/remove-all-orphans-media";
import {calculateAchievementsTask} from "@/lib/server/tasks/definitions/calculate-achievements.task";
import {inactiveAccountDeletionTask} from "@/lib/server/tasks/definitions/inactive-account-deletion.task";
import {precomputePlatformStatsTask} from "@/lib/server/tasks/definitions/precompute-platform-stats.task";
import {removeUnusedMediaCoversTask} from "@/lib/server/tasks/definitions/remove-unused-media-covers.task";
import {deleteNonActivatedUsersTask} from "@/lib/server/tasks/definitions/delete-non-activated-users.task";
import {createMediaNotificationsTask} from "@/lib/server/tasks/definitions/create-media-notifications.task";
import {removeUnusedProfileImagesTask} from "@/lib/server/tasks/definitions/remove-unused-profile-images.task";


export const maintenanceTask = defineTask({
    name: "maintenance" as const,
    visibility: "admin",
    description: "Run all daily maintenance tasks in sequence",
    inputSchema: z.object({}),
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
