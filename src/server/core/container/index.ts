import {AuthorizationService} from "@/server/authorization";
import {StatsService} from "@/server/domain/stats/stats.service";
import {AdminService} from "@/server/domain/admin/admin.service";
import {SocialService} from "@/server/domain/social/social.service";
import {AccountService} from "@/server/domain/account/account.service";
import {ProfileService} from "@/server/domain/profile/profile.service";
import {StatsRepository} from "@/server/domain/stats/stats.repository";
import {WcfService} from "@/server/domain/which-came-first/wcf.service";
import {SocialRepository} from "@/server/domain/social/social.repository";
import {MediadleService} from "@/server/domain/mediadle/mediadle.service";
import {AccountRepository} from "@/server/domain/account/account.repository";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import {WcfRepository} from "@/server/domain/which-came-first/wcf.repository";
import {YearRecapService} from "@/server/domain/year-recap/year-recap.service";
import {MediadleRepository} from "@/server/domain/mediadle/mediadle.repository";
import {type CacheManager, setupCacheManager} from "@/server/core/cache/cache-manager";
import {CollectionsService} from "@/server/domain/collections/collections.service";
import {SharedLinksService} from "@/server/domain/shared-links/shared-links.service";
import {YearRecapRepository} from "@/server/domain/year-recap/year-recap.repository";
import {MediaTrackingService} from "@/server/domain/tracking/media-tracking.service";
import {UpdateHistoryService} from "@/server/domain/tracking/update-history.service";
import {AchievementsService} from "@/server/domain/achievements/achievements.service";
import {MediaOfYearService} from "@/server/domain/media-of-year/media-of-year.service";
import {TasteSimilarityService} from "@/server/domain/social/taste-similarity.service";
import {type MediaModule, setupMediaModule} from "@/server/core/container/media.module";
import {InactiveAccountService} from "@/server/domain/account/inactive-account.service";
import {FeatureVotesService} from "@/server/domain/feature-votes/feature-votes.service";
import {NotificationsService} from "@/server/domain/notifications/notifications.service";
import {CollectionsRepository} from "@/server/domain/collections/collections.repository";
import {MonthlyActivityService} from "@/server/domain/tracking/monthly-activity.service";
import {type ImportModule, setupImportModule} from "@/server/core/container/import.module";
import {UpdateHistoryRepository} from "@/server/domain/tracking/update-history.repository";
import {AchievementsRepository} from "@/server/domain/achievements/achievements.repository";
import {MediaOfYearRepository} from "@/server/domain/media-of-year/media-of-year.repository";
import {TasteSimilarityRepository} from "@/server/domain/social/taste-similarity.repository";
import {InactiveAccountRepository} from "@/server/domain/account/inactive-account.repository";
import {FeatureVotesRepository} from "@/server/domain/feature-votes/feature-votes.repository";
import {NotificationsRepository} from "@/server/domain/notifications/notifications.repository";
import {MonthlyActivityRepository} from "@/server/domain/tracking/monthly-activity.repository";
import {type ApiClientModule, type ProviderModule, setupApiClientsModule, setupProviderModule} from "@/server/core/container/provider.module";


export interface AppContainer {
    cacheManager: CacheManager;
    apiClients: ApiClientModule;
    registries: MediaModule["registries"] & ImportModule["registries"] & ProviderModule["registries"];
    repositories: {
        stats: typeof StatsRepository;
        social: typeof SocialRepository;
        account: typeof AccountRepository;
        profile: typeof ProfileRepository;
        mediadle: typeof MediadleRepository;
        whichCameFirst: typeof WcfRepository;
        collections: typeof CollectionsRepository;
        mediaOfYear: typeof MediaOfYearRepository;
        activity: typeof MonthlyActivityRepository;
        achievements: typeof AchievementsRepository;
        featureVotes: typeof FeatureVotesRepository;
        notifications: typeof NotificationsRepository;
        updateHistory: typeof UpdateHistoryRepository;
        inactiveAccount: typeof InactiveAccountRepository;
        tasteSimilarity: typeof TasteSimilarityRepository;
    } & ImportModule["repositories"];
    services: {
        stats: StatsService;
        admin: AdminService;
        social: SocialService;
        account: AccountService;
        profile: ProfileService;
        mediadle: MediadleService;
        whichCameFirst: WcfService;
        yearRecap: YearRecapService;
        mediaOfYear: MediaOfYearService;
        collections: CollectionsService;
        sharedLinks: SharedLinksService;
        activity: MonthlyActivityService;
        achievements: AchievementsService;
        featureVotes: FeatureVotesService;
        updateHistory: UpdateHistoryService;
        mediaTracking: MediaTrackingService;
        notifications: NotificationsService;
        authorization: AuthorizationService;
        inactiveAccount: InactiveAccountService;
        tasteSimilarity: TasteSimilarityService;
    } & ImportModule["services"];
}


let containerPromise: Promise<AppContainer> | null = null;


async function initContainer(): Promise<AppContainer> {
    const mediaModule = setupMediaModule();
    const cacheManager = await setupCacheManager();
    const apiClients = await setupApiClientsModule();

    const repositories = {
        stats: StatsRepository,
        social: SocialRepository,
        account: AccountRepository,
        profile: ProfileRepository,
        mediadle: MediadleRepository,
        whichCameFirst: WcfRepository,
        collections: CollectionsRepository,
        mediaOfYear: MediaOfYearRepository,
        activity: MonthlyActivityRepository,
        achievements: AchievementsRepository,
        featureVotes: FeatureVotesRepository,
        notifications: NotificationsRepository,
        updateHistory: UpdateHistoryRepository,
        inactiveAccount: InactiveAccountRepository,
        tasteSimilarity: TasteSimilarityRepository,
    };

    const notificationsService = new NotificationsService(repositories.notifications);
    const inactiveAccountService = new InactiveAccountService(repositories.inactiveAccount);
    const socialService = new SocialService(repositories.social, repositories.notifications);

    const authorizationService = new AuthorizationService(socialService);
    const updateHistoryService = new UpdateHistoryService(repositories.updateHistory);
    const activityService = new MonthlyActivityService(repositories.activity, mediaModule.registries.mediaMonthlyActivity);

    const statsService = new StatsService(
        repositories.stats,
        activityService,
        repositories.achievements,
        repositories.updateHistory,
        mediaModule.registries.mediaStatistics,
    );

    const accountService = new AccountService(repositories.account, inactiveAccountService);
    const achievementsService = new AchievementsService(repositories.achievements, mediaModule.registries.mediaAchievements, cacheManager);

    const yearRecapService = new YearRecapService(repositories.activity, mediaModule.registries.mediaMonthlyActivity, YearRecapRepository);
    const mediaOfYearService = new MediaOfYearService(
        repositories.mediaOfYear,
        repositories.profile,
        mediaModule.registries.mediaMonthlyActivity,
        mediaModule.registries.mediaService,
        yearRecapService,
    );

    const providerModule = setupProviderModule(mediaModule, apiClients);
    const importModule = setupImportModule(mediaModule, providerModule);

    return {
        apiClients,
        cacheManager,
        repositories: {
            ...repositories,
            ...importModule.repositories,
        },
        services: {
            stats: statsService,
            social: socialService,
            account: accountService,
            activity: activityService,
            achievements: achievementsService,
            updateHistory: updateHistoryService,
            authorization: authorizationService,
            notifications: notificationsService,
            inactiveAccount: inactiveAccountService,
            mediadle: new MediadleService(repositories.mediadle),
            tasteSimilarity: new TasteSimilarityService(repositories.tasteSimilarity),
            profile: new ProfileService(repositories.profile, mediaModule.registries.mediaService),
            featureVotes: new FeatureVotesService(repositories.featureVotes, notificationsService),
            admin: new AdminService(accountService, statsService, mediaModule.registries.mediaStatistics),
            whichCameFirst: new WcfService(repositories.whichCameFirst, mediaModule.registries.mediaService),
            yearRecap: yearRecapService,
            mediaOfYear: mediaOfYearService,
            collections: new CollectionsService(authorizationService, repositories.collections, mediaModule.registries.mediaService),
            sharedLinks: new SharedLinksService(repositories.collections, mediaModule.registries.mediaService),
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


export function getContainer() {
    if (!containerPromise) {
        containerPromise = initContainer().catch((error) => {
            containerPromise = null;
            throw error;
        });
    }
    return containerPromise;
}
