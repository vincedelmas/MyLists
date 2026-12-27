import {AuthorizationService} from "@/server/authorization";
import {StatsService} from "@/server/domain/stats/stats.service";
import {AdminService} from "@/server/domain/admin/admin.service";
import {SocialService} from "@/server/domain/social/social.service";
import {setupCacheManager} from "@/server/core/cache/cache-manager";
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
import {UpdateHistoryService} from "@/server/domain/tracking/update-history.service";
import {AchievementsService} from "@/server/domain/achievements/achievements.service";
import {MediaOfYearService} from "@/server/domain/media-of-year/media-of-year.service";
import {TasteSimilarityService} from "@/server/domain/social/taste-similarity.service";
import {InactiveAccountService} from "@/server/domain/account/inactive-account.service";
import {FeatureVotesService} from "@/server/domain/feature-votes/feature-votes.service";
import {NotificationsService} from "@/server/domain/notifications/notifications.service";
import {CollectionsRepository} from "@/server/domain/collections/collections.repository";
import {MonthlyActivityService} from "@/server/domain/tracking/monthly-activity.service";
import {UpdateHistoryRepository} from "@/server/domain/tracking/update-history.repository";
import {AchievementsRepository} from "@/server/domain/achievements/achievements.repository";
import {MediaOfYearRepository} from "@/server/domain/media-of-year/media-of-year.repository";
import {TasteSimilarityRepository} from "@/server/domain/social/taste-similarity.repository";
import {InactiveAccountRepository} from "@/server/domain/account/inactive-account.repository";
import {FeatureVotesRepository} from "@/server/domain/feature-votes/feature-votes.repository";
import {NotificationsRepository} from "@/server/domain/notifications/notifications.repository";
import {MonthlyActivityRepository} from "@/server/domain/tracking/monthly-activity.repository";
import {setupApiClientsModule, setupProviderModule} from "@/server/core/container/provider.module";


function initContainer() {
    const mediaModule = setupMediaModule();
    const cacheManager = setupCacheManager();
    const apiClients = setupApiClientsModule(cacheManager);

    const notificationsService = new NotificationsService(NotificationsRepository);
    const socialService = new SocialService(SocialRepository, NotificationsRepository);
    const inactiveAccountService = new InactiveAccountService(InactiveAccountRepository);

    const authorizationService = new AuthorizationService(socialService);
    const updateHistoryService = new UpdateHistoryService(UpdateHistoryRepository);
    const activityService = new MonthlyActivityService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity);

    const statsService = new StatsService(
        StatsRepository,
        activityService,
        AchievementsRepository,
        UpdateHistoryRepository,
        mediaModule.registries.mediaStatistics,
    );

    const accountService = new AccountService(AccountRepository, inactiveAccountService);
    const achievementsService = new AchievementsService(AchievementsRepository, mediaModule.registries.mediaAchievements, cacheManager);

    const yearRecapService = new YearRecapService(MonthlyActivityRepository, mediaModule.registries.mediaMonthlyActivity, YearRecapRepository);
    const mediaOfYearService = new MediaOfYearService(
        MediaOfYearRepository,
        ProfileRepository,
        mediaModule.registries.mediaMonthlyActivity,
        mediaModule.registries.mediaService,
        yearRecapService,
    );

    const providerModule = setupProviderModule(mediaModule, apiClients);
    const importModule = setupImportModule(mediaModule, providerModule);

    return {
        apiClients,
        cacheManager,
        services: {
            stats: statsService,
            social: socialService,
            account: accountService,
            activity: activityService,
            yearRecap: yearRecapService,
            mediaOfYear: mediaOfYearService,
            achievements: achievementsService,
            updateHistory: updateHistoryService,
            authorization: authorizationService,
            notifications: notificationsService,
            inactiveAccount: inactiveAccountService,
            mediadle: new MediadleService(MediadleRepository),
            tasteSimilarity: new TasteSimilarityService(TasteSimilarityRepository),
            whichCameFirst: new WcfService(WcfRepository, mediaModule.registries.mediaService),
            profile: new ProfileService(ProfileRepository, mediaModule.registries.mediaService),
            featureVotes: new FeatureVotesService(FeatureVotesRepository, notificationsService),
            admin: new AdminService(accountService, statsService, mediaModule.registries.mediaStatistics),
            sharedLinks: new SharedLinksService(CollectionsRepository, mediaModule.registries.mediaService),
            collections: new CollectionsService(authorizationService, CollectionsRepository, mediaModule.registries.mediaService),
            mediaTracking: new MediaTrackingService(
                statsService,
                activityService,
                updateHistoryService,
                notificationsService,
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
