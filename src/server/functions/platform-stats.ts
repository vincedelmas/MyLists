import {statsActiveTabSchema} from "@/shared/schemas/stats.schema";
import {createServerFn} from "@tanstack/react-start";
import {getContainer} from "@/server/core/container";
import {publicAuthMiddleware} from "@/server/middlewares/authentication";
import {getPlatformStatsData} from "@/server/domain/stats/platform-stats-data";
import {getPlatformStatsCacheKey, ONE_DAY_CACHE_TTL_MS} from "@/server/core/cache/cache-keys";


export const getPlatformStats = createServerFn({ method: "GET" })
    .middleware([publicAuthMiddleware])
    .validator(statsActiveTabSchema)
    .handler(async ({ data: { activeTab } }) => {
        const container = await getContainer();

        return container.cacheManager.wrap(
            getPlatformStatsCacheKey(activeTab),
            () => getPlatformStatsData(activeTab),
            { ttl: ONE_DAY_CACHE_TTL_MS },
        );
    });
