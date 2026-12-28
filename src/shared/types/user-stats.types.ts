import type {TvStatistics} from "@/server/domain/media/tv/tv.statistics";
import type {MangaStatistics} from "@/server/domain/media/manga/manga.statistics";
import type {GamesStatistics} from "@/server/domain/media/games/games.statistics";
import type {BooksStatistics} from "@/server/domain/media/books/books.statistics";
import type {MoviesStatistics} from "@/server/domain/media/movies/movies.statistics";
import type {MediaType, RatingSystemType} from "@/shared/utils/enums";
import type {getAggregatedMediaStats, userAdvancedSummaryStats} from "@/server/domain/stats/stats.reads";
import type {getMediaUpdateFingerprint} from "@/server/domain/tracking/update-history.reads";
import type {getActivityStatsByMonth} from "@/server/domain/tracking/monthly-activity.reads";


type StatsScope = "user" | "platform";

type DashboardContext = {
    scope: StatsScope;
    ratingSystem: RatingSystemType;
    activatedMediaTypes: MediaType[];
};

type OverviewStats = ReturnType<typeof userAdvancedSummaryStats> & DashboardContext & {
    mediaType: null;
    kind: "overview";
};

type BaseMediaStats = ReturnType<typeof getAggregatedMediaStats>;
type ActivityStats = { activityByMonth: ReturnType<typeof getActivityStatsByMonth> };
type UpdatesStats = { updateFingerprint: ReturnType<typeof getMediaUpdateFingerprint> };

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
export type ExtractStatsByType<T extends MediaType | null> = Extract<UserStatsResult, { mediaType: T }>;
