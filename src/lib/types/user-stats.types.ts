import type {TvStatistics} from "@/lib/server/domain/media/tv";
import type {MediaType, RatingSystemType} from "@/lib/utils/enums";
import type {MangaStatistics} from "@/lib/server/domain/media/manga";
import type {GamesStatistics} from "@/lib/server/domain/media/games";
import type {BooksStatistics} from "@/lib/server/domain/media/books";
import type {MoviesStatistics} from "@/lib/server/domain/media/movies";
import type {StatsService} from "@/lib/server/domain/stats/stats.service";
import type {StatsRepository} from "@/lib/server/domain/stats/stats.repository";
import type {MonthlyActivityService} from "@/lib/server/domain/tracking/monthly-activity.service";
import type {UpdateHistoryRepository} from "@/lib/server/domain/tracking/update-history.repository";


type StatsScope = "user" | "platform";

type DashboardContext = {
    scope: StatsScope;
    ratingSystem: RatingSystemType;
    activatedMediaTypes: MediaType[];
};

type OverviewStats = Awaited<ReturnType<StatsService["userAdvancedSummaryStats"]>> & DashboardContext & {
    mediaType: null;
    kind: "overview";
};

type BaseMediaStats = Awaited<ReturnType<typeof StatsRepository.getAggregatedMediaStats>>;
type ActivityStats = { activityByMonth: Awaited<ReturnType<MonthlyActivityService["getActivityStatsByMonth"]>> };
type UpdatesStats = { updateFingerprint: Awaited<ReturnType<typeof UpdateHistoryRepository.mediaUpdateFingerprint>> };

type TvSpecificStats = Awaited<ReturnType<TvStatistics["calculateAdvancedMediaStats"]>>;
type MoviesSpecificStats = Awaited<ReturnType<MoviesStatistics["calculateAdvancedMediaStats"]>>;
type GamesSpecificStats = Awaited<ReturnType<GamesStatistics["calculateAdvancedMediaStats"]>>;
type BooksSpecificStats = Awaited<ReturnType<BooksStatistics["calculateAdvancedMediaStats"]>>;
type MangaSpecificStats = Awaited<ReturnType<MangaStatistics["calculateAdvancedMediaStats"]>>;

export type AdvancedMediaStats =
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.SERIES; specificMediaStats: TvSpecificStats })
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.ANIME; specificMediaStats: TvSpecificStats })
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.MOVIES; specificMediaStats: MoviesSpecificStats })
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.GAMES; specificMediaStats: GamesSpecificStats })
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.BOOKS; specificMediaStats: BooksSpecificStats })
    | (BaseMediaStats & UpdatesStats & ActivityStats & DashboardContext & { kind: "media"; mediaType: typeof MediaType.MANGA; specificMediaStats: MangaSpecificStats });

export type UserStatsResult = OverviewStats | AdvancedMediaStats;
export type MediaStatsFor<T extends MediaType> = ExtractStatsByType<T>;
export type ExtractStatsByType<T extends MediaType | null> = Extract<UserStatsResult, { mediaType: T }>;
