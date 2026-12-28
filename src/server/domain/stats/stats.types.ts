import type * as statsReads from "@/server/domain/stats/stats.reads";
import type {MediaType, RatingSystemType} from "@/shared/utils/enums";
import type {MediaModuleByType} from "@/server/domain/media/media.registries";
import type * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import type * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";


export type AdvancedMediaStats = {
    [T in MediaType]: ReturnType<typeof statsReads.getAggregatedMediaStats> & {
        scope: "user" | "platform";
        kind: "media";
        mediaType: T;
        ratingSystem: RatingSystemType;
        activatedMediaTypes: MediaType[];
        activityByMonth: ReturnType<typeof monthlyActivityReads.getActivityStatsByMonth>;
        updateFingerprint: ReturnType<typeof updateHistoryReads.getMediaUpdateFingerprint>;
        specificMediaStats: ReturnType<MediaModuleByType[T]["statistics"]["calculateAdvancedMediaStats"]>;
    };
}[MediaType];
