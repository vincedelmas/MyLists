import type {StatsActiveTab} from "@/lib/schemas/stats.schema";
import {getContainer} from "@/lib/server/core/container";
import {MediaType, RatingSystemType} from "@/lib/utils/enums";
import {AdvancedMediaStats} from "@/lib/types/user-stats.types";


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
