import * as z from "zod";
import {defineTask} from "@/server/tasks/define-task";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


export const computeUsersStatsTask = defineTask({
    name: "compute-users-stats" as const,
    description: "Recompute pre-computed stats for all users or specific users",
    inputSchema: z.object({
        userIds: z.array(z.number().int().positive()).optional().describe("User IDs to recompute (all users if omitted)"),
    }),
    handler: async (ctx, { userIds }) => {
        for (const mediaType of ALL_MEDIA_TYPES) {
            await ctx.step(`stats-${mediaType}`, async () => {
                const mediaStatistics = getMediaModule(mediaType).statistics;

                statsMutations.recomputeUsersMediaStats(mediaType, () => {
                    const userMediaStats = mediaStatistics.computeAllUsersStats(userIds);

                    if (userMediaStats.length === 0) {
                        ctx.warn(`No users found with ${mediaType} data to compute.`);
                    }

                    return userMediaStats;
                });
            });
        }
    },
});
