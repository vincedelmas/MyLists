import {StatsService} from "@/server/domain/stats/stats.service";
import {AdminService} from "@/server/domain/admin/admin.service";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {setupMediaModule} from "@/server/core/container/media.module";
import {StatsRepository} from "@/server/domain/stats/stats.repository";
import {setupImportModule} from "@/server/core/container/import.module";
import {MediaTrackingService} from "@/server/domain/tracking/media-tracking.service";
import {AchievementsService} from "@/server/domain/achievements/achievements.service";
import {MonthlyActivityService} from "@/server/domain/tracking/monthly-activity.service";
import {AchievementsRepository} from "@/server/domain/achievements/achievements.repository";
import {MonthlyActivityRepository} from "@/server/domain/tracking/monthly-activity.repository";
import {setupProviderModule} from "@/server/core/container/provider.module";


function initContainer() {
    const mediaModule = setupMediaModule();
    const cacheManager = getCacheManager();

    const activityService = new MonthlyActivityService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity);

    const statsService = new StatsService(
        StatsRepository,
        activityService,
        AchievementsRepository,
        mediaModule.registries.mediaStatistics,
    );

    const achievementsService = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements, cacheManager);

    const providerModule = setupProviderModule();
    const importModule = setupImportModule(mediaModule, providerModule);

    return {
        cacheManager,
        services: {
            stats: statsService,
            activity: activityService,
            achievements: achievementsService,
            admin: new AdminService(statsService, mediaModule.registries.mediaStatistics),
            mediaTracking: new MediaTrackingService(
                statsService,
                activityService,
                mediaModule.registries.mediaService,
            ),
            ...importModule.services,
        },
        registries: {
            ...mediaModule.registries,
            ...importModule.registries,
            ...providerModule.registries,
        },
    };
}


export type AppContainer = ReturnType<typeof initContainer>;


let container: AppContainer | null = null;


export function getContainer() {
    return (container ??= initContainer());
}
