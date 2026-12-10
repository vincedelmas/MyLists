import type {MediaType, TvMediaType} from "@/lib/utils/enums";
import type {mediaDetailsOptions} from "@/lib/client/react-query/query-options/media.options";
import type {tasteMatchesOptions} from "@/lib/client/react-query/query-options/taste-matches.options";
import type {historyOptions, mediaListOptions} from "@/lib/client/react-query/query-options/user-media.options";
import type {
    achievementOptions,
    hallOfFameOptions,
    profileHeaderOptions,
    profileOptions,
    profileRecentFeedOptions,
    profileSummaryOptions,
} from "@/lib/client/react-query/query-options/user.options";


type QueryOptionData<T extends (...args: never[]) => { queryFn?: (...args: never[]) => unknown }> =
    Awaited<ReturnType<NonNullable<ReturnType<T>["queryFn"]>>>;

type ExtractEntryByMediaType<U, T extends MediaType> =
    T extends typeof MediaType.GAMES ? Extract<U, { playtime: unknown }> :
        T extends TvMediaType ? Extract<U, { currentSeason: unknown }> :
            T extends typeof MediaType.BOOKS ? Extract<U, { actualPage: unknown }> :
                T extends typeof MediaType.MANGA ? Extract<U, { currentChapter: unknown }> :
                    T extends typeof MediaType.MOVIES ? Exclude<U, { playtime: unknown } | { currentSeason: unknown } | { actualPage: unknown } | { currentChapter: unknown }> :
                        never;


// --- Inferred Query Options Types -----------------------------------------------------
type ProfileOptionsType = QueryOptionData<typeof profileOptions>;
type ProfileSummaryOptionsType = QueryOptionData<typeof profileSummaryOptions>;
type MediaListOptionsType = QueryOptionData<typeof mediaListOptions>;
type MediaDetailsOptionsType = QueryOptionData<typeof mediaDetailsOptions>;
type HofOptionsType = QueryOptionData<typeof hallOfFameOptions>;

export type HistoryOptionsType = QueryOptionData<typeof historyOptions>;
export type ProfileHeaderOptionsType = QueryOptionData<typeof profileHeaderOptions>;

export type AchPageData = QueryOptionData<typeof achievementOptions>;
export type AchCard = AchPageData["items"][number];
export type AchSummary = AchPageData["summary"];

export type HofUserData = HofOptionsType["items"][number];
export type HofUserRank = HofOptionsType["userRanks"];
export type TasteMatch = NonNullable<QueryOptionData<typeof tasteMatchesOptions>["featuredMatch"]>;


// --- User Media Details Types ----------------------------------------------------
export type UserMedia = NonNullable<MediaDetailsOptionsType["userMedia"]>;
export type ExtractUserMediaByType<T extends MediaType> = ExtractEntryByMediaType<UserMedia, T>;


// --- Media Details Types ---------------------------------------------------------
export type MediaDetails = MediaDetailsOptionsType["media"];
export type MediaFollowsDetails = MediaDetailsOptionsType["followsData"];
export type ExtractMediaDetailsByType<T extends MediaType> =
    T extends typeof MediaType.GAMES ? Extract<MediaDetails, { gameEngine: unknown }> :
        T extends TvMediaType ? Extract<MediaDetails, { totalEpisodes: unknown }> :
            T extends typeof MediaType.BOOKS ? Extract<MediaDetails, { pages: unknown }> :
                T extends typeof MediaType.MANGA ? Extract<MediaDetails, { chapters: unknown }> :
                    T extends typeof MediaType.MOVIES ? Extract<MediaDetails, { tagline: unknown }> :
                        never;


// --- Follows List Types -----------------------------------------------------------
export type FollowData = MediaDetailsOptionsType["followsData"][number];
type FollowUserMedia = FollowData["userMedia"];
export type ExtractFollowByType<T extends MediaType> = FollowData & { userMedia: ExtractEntryByMediaType<FollowUserMedia, T> };


// --- Media List Types -------------------------------------------------------------
export type ListPagination = MediaListOptionsType["results"]["pagination"];
export type UserMediaItem = MediaListOptionsType["results"]["items"][number];
export type ExtractListByType<T extends MediaType> = ExtractEntryByMediaType<UserMediaItem, T>;


// --- Types for ProfileOptions ------------------------------------------------------
export type UserDataType = ProfileHeaderOptionsType["userData"];
export type UserFollowsType = ProfileOptionsType["userFollows"];
export type AchievementsType = ProfileOptionsType["achievements"];
export type PerMediaSummaryType = ProfileSummaryOptionsType["perMediaSummary"];
export type MediaGlobalSummaryType = ProfileSummaryOptionsType["mediaGlobalSummary"];
export type UserUpdateType = QueryOptionData<typeof profileRecentFeedOptions>[number];
