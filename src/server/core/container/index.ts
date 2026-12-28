import {AuthorizationService} from "@/server/authorization";
import {StatsService} from "@/server/domain/stats/stats.service";
import {AdminService} from "@/server/domain/admin/admin.service";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {setupMediaModule} from "@/server/core/container/media.module";
import {AccountService} from "@/server/domain/account/account.service";
import {ProfileService} from "@/server/domain/profile/profile.service";
import {StatsRepository} from "@/server/domain/stats/stats.repository";
import {setupImportModule} from "@/server/core/container/import.module";
import {AccountRepository} from "@/server/domain/account/account.repository";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import {CollectionsService} from "@/server/domain/collections/collections.service";
import {SharedLinksService} from "@/server/domain/shared-links/shared-links.service";
import {MediaTrackingService} from "@/server/domain/tracking/media-tracking.service";
import {AchievementsService} from "@/server/domain/achievements/achievements.service";
import {CollectionsRepository} from "@/server/domain/collections/collections.repository";
import {MonthlyActivityService} from "@/server/domain/tracking/monthly-activity.service";
import {AchievementsRepository} from "@/server/domain/achievements/achievements.repository";
import {MonthlyActivityRepository} from "@/server/domain/tracking/monthly-activity.repository";
import {setupProviderModule} from "@/server/core/container/provider.module";


function initContainer() {
    const mediaModule = setupMediaModule();
    const cacheManager = getCacheManager();

    const authorizationService = new AuthorizationService();
    const activityService = new MonthlyActivityService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity);

    const statsService = new StatsService(
        StatsRepository,
        activityService,
        AchievementsRepository,
        mediaModule.registries.mediaStatistics,
    );

    const accountService = new AccountService(AccountRepository);
    const achievementsService = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements, cacheManager);

    const providerModule = setupProviderModule();
    const importModule = setupImportModule(mediaModule, providerModule);

    return {
        cacheManager,
        services: {
            stats: statsService,
            account: accountService,
            activity: activityService,
            achievements: achievementsService,
            authorization: authorizationService,
            profile: new ProfileService(ProfileRepository, mediaModule.registries.mediaService),
            admin: new AdminService(accountService, statsService, mediaModule.registries.mediaStatistics),
            sharedLinks: new SharedLinksService(CollectionsRepository, mediaModule.registries.mediaService),
            collections: new CollectionsService(authorizationService, CollectionsRepository, mediaModule.registries.mediaService),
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
