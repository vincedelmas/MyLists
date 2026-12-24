import type {StatsActiveTab} from "@/shared/schemas/stats.schema";
import {getContainer} from "@/server/core/container";
import {MediaType, RatingSystemType} from "@/shared/utils/enums";
import {AdvancedMediaStats} from "@/shared/types/user-stats.types";


export const getPlatformStatsData = async (activeTab: StatsActiveTab) => {
    const statsService = await getContainer().then(c => c.services.stats);

    if (activeTab === "overview") {
        const platformStats = await statsService.platformAdvancedStatsSummary();
        return {
            ...platformStats,
            mediaType: null,
            kind: "overview" as const,
            scope: "platform" as const,
            ratingSystem: RatingSystemType.SCORE,
            activatedMediaTypes: Object.values(MediaType),
        };
    }

    const mediaStats = await statsService.platformMediaAdvancedStats(activeTab);
    return {
        ...mediaStats,
        mediaType: activeTab,
        kind: "media" as const,
        scope: "platform" as const,
        ratingSystem: RatingSystemType.SCORE,
        activatedMediaTypes: Object.values(MediaType),
    } as AdvancedMediaStats;
};
