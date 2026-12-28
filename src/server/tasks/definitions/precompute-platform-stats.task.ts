import {MediaType} from "@/shared/utils/enums";
import {defineTask} from "@/server/tasks/define-task";
import * as statsReads from "@/server/domain/stats/stats.reads";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {getPlatformStatsCacheKey, ONE_DAY_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";


export const precomputePlatformStatsTask = defineTask({
    name: "precompute-platform-stats" as const,
    description: "Pre-cache platform stats (overview and media types)",
    handler: async (ctx) => {
        const cacheManager = getCacheManager();

        await ctx.step("platform-stats-overview", async () => {
            const data = statsReads.getPlatformStatsData("overview");
            await cacheManager.set(getPlatformStatsCacheKey("overview"), data, ONE_DAY_CACHE_TTL_MS);
        });

        for (const mediaType of Object.values(MediaType)) {
            await ctx.step(`platform-stats-${mediaType}`, async () => {
                const data = statsReads.getPlatformStatsData(mediaType);
                await cacheManager.set(getPlatformStatsCacheKey(mediaType), data, ONE_DAY_CACHE_TTL_MS);
            });
        }
    },
});
