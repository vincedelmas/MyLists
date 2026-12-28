import {AuthorizationService} from "@/server/authorization";
import {StatsService} from "@/server/domain/stats/stats.service";
import {AdminService} from "@/server/domain/admin/admin.service";
import {SocialService} from "@/server/domain/social/social.service";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {setupMediaModule} from "@/server/core/container/media.module";
import {AccountService} from "@/server/domain/account/account.service";
import {ProfileService} from "@/server/domain/profile/profile.service";
import {StatsRepository} from "@/server/domain/stats/stats.repository";
import {WcfService} from "@/server/domain/which-came-first/wcf.service";
import {setupImportModule} from "@/server/core/container/import.module";
import {SocialRepository} from "@/server/domain/social/social.repository";
import {MediadleService} from "@/server/domain/mediadle/mediadle.service";
import {AccountRepository} from "@/server/domain/account/account.repository";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import {WcfRepository} from "@/server/domain/which-came-first/wcf.repository";
import {YearRecapService} from "@/server/domain/year-recap/year-recap.service";
import {MediadleRepository} from "@/server/domain/mediadle/mediadle.repository";
import {CollectionsService} from "@/server/domain/collections/collections.service";
import {SharedLinksService} from "@/server/domain/shared-links/shared-links.service";
import {YearRecapRepository} from "@/server/domain/year-recap/year-recap.repository";
import {MediaTrackingService} from "@/server/domain/tracking/media-tracking.service";
import {AchievementsService} from "@/server/domain/achievements/achievements.service";
import {MediaOfYearService} from "@/server/domain/media-of-year/media-of-year.service";
import {TasteSimilarityService} from "@/server/domain/social/taste-similarity.service";
import {CollectionsRepository} from "@/server/domain/collections/collections.repository";
import {MonthlyActivityService} from "@/server/domain/tracking/monthly-activity.service";
import {AchievementsRepository} from "@/server/domain/achievements/achievements.repository";
import {MediaOfYearRepository} from "@/server/domain/media-of-year/media-of-year.repository";
import {TasteSimilarityRepository} from "@/server/domain/social/taste-similarity.repository";
import {MonthlyActivityRepository} from "@/server/domain/tracking/monthly-activity.repository";
import {setupProviderModule} from "@/server/core/container/provider.module";


function initContainer() {
    const mediaModule = setupMediaModule();
    const cacheManager = getCacheManager();

    const socialService = new SocialService(SocialRepository);

    const authorizationService = new AuthorizationService(socialService);
    const activityService = new MonthlyActivityService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity);

    const statsService = new StatsService(
        StatsRepository,
        activityService,
        AchievementsRepository,
        mediaModule.registries.mediaStatistics,
    );

    const accountService = new AccountService(AccountRepository);
    const achievementsService = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements, cacheManager);

    const yearRecapService = new YearRecapService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity, YearRecapRepository);
    const mediaOfYearService = new MediaOfYearService(
        MediaOfYearRepository,
        ProfileRepository,
        mediaModule.registries.mediaMonthlyActivity,
        mediaModule.registries.mediaService,
        yearRecapService,
    );

    const providerModule = setupProviderModule();
    const importModule = setupImportModule(mediaModule, providerModule);

    return {
        cacheManager,
        services: {
            stats: statsService,
            social: socialService,
            account: accountService,
            activity: activityService,
            yearRecap: yearRecapService,
            mediaOfYear: mediaOfYearService,
            achievements: achievementsService,
            authorization: authorizationService,
            mediadle: new MediadleService(MediadleRepository),
            tasteSimilarity: new TasteSimilarityService(TasteSimilarityRepository),
            whichCameFirst: new WcfService(WcfRepository, mediaModule.registries.mediaService),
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
