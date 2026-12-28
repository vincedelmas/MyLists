import type {InferRouterOutputs} from "@orpc/server";
import type {AppRouter} from "@/server/rpc/router";
import type {MediaType, TvMediaType} from "@/shared/utils/enums";


export type RouterOutputs = InferRouterOutputs<AppRouter>;


type ExtractEntryByMediaType<U, T extends MediaType> =
    T extends typeof MediaType.GAMES ? Extract<U, { playtime: unknown }> :
        T extends TvMediaType ? Extract<U, { currentSeason: unknown }> :
            T extends typeof MediaType.BOOKS ? Extract<U, { actualPage: unknown }> :
                T extends typeof MediaType.MANGA ? Extract<U, { currentChapter: unknown }> :
                    T extends typeof MediaType.MOVIES ? Exclude<U, { playtime: unknown } | { currentSeason: unknown } | { actualPage: unknown } | { currentChapter: unknown }> :
                        never;


// --- Inferred RPC Output Types --------------------------------------------------------
type ProfileOutput = RouterOutputs["profile"]["get"];
type ProfileSummaryOutput = RouterOutputs["profile"]["getSummary"];
type MediaListOutput = RouterOutputs["lists"]["getMediaList"];
type MediaDetailsOutput = RouterOutputs["media"]["getDetails"];
type HofOutput = RouterOutputs["stats"]["getHallOfFame"];

export type HistoryOptionsType = RouterOutputs["userMedia"]["getHistory"];
export type ProfileHeaderOptionsType = RouterOutputs["profile"]["getHeader"];

export type AchPageData = RouterOutputs["achievements"]["getUserPage"];
export type AchCard = AchPageData["items"][number];
export type AchSummary = AchPageData["summary"];

export type HofUserData = HofOutput["items"][number];
export type HofUserRank = HofOutput["userRanks"];
export type TasteMatch = NonNullable<RouterOutputs["social"]["getTasteMatches"]["featuredMatch"]>;


// --- User Media Details Types ---------------------------------------------------------
export type UserMedia = NonNullable<MediaDetailsOutput["userMedia"]>;
export type ExtractUserMediaByType<T extends MediaType> = ExtractEntryByMediaType<UserMedia, T>;


// --- Media Details Types --------------------------------------------------------------
export type MediaDetails = MediaDetailsOutput["media"];
export type MediaFollowsDetails = MediaDetailsOutput["followsData"];
export type ExtractMediaDetailsByType<T extends MediaType> =
    T extends typeof MediaType.GAMES ? Extract<MediaDetails, { gameEngine: unknown }> :
        T extends TvMediaType ? Extract<MediaDetails, { totalEpisodes: unknown }> :
            T extends typeof MediaType.BOOKS ? Extract<MediaDetails, { pages: unknown }> :
                T extends typeof MediaType.MANGA ? Extract<MediaDetails, { chapters: unknown }> :
                    T extends typeof MediaType.MOVIES ? Extract<MediaDetails, { tagline: unknown }> :
                        never;


// --- Follows List Types ---------------------------------------------------------------
type FollowData = MediaDetailsOutput["followsData"][number];
type FollowUserMedia = FollowData["userMedia"];
export type ExtractFollowByType<T extends MediaType> = FollowData & { userMedia: ExtractEntryByMediaType<FollowUserMedia, T> };


// --- Media List Types -----------------------------------------------------------------
export type ListPagination = MediaListOutput["results"]["pagination"];
export type UserMediaItem = MediaListOutput["results"]["items"][number];
export type ExtractListByType<T extends MediaType> = ExtractEntryByMediaType<UserMediaItem, T>;


// --- Profile Types --------------------------------------------------------------------
export type UserDataType = ProfileHeaderOptionsType["userData"];
export type UserFollowsType = ProfileOutput["userFollows"];
export type AchievementsType = ProfileOutput["achievements"];
export type PerMediaSummaryType = ProfileSummaryOutput["perMediaSummary"];
export type MediaGlobalSummaryType = ProfileSummaryOutput["mediaGlobalSummary"];
export type UserUpdateType = RouterOutputs["profile"]["getRecentFeed"][number];


// --- Stats & Recap Types --------------------------------------------------------------
export type YearRecap = RouterOutputs["stats"]["getYearRecap"];
export type UserStatsResult = RouterOutputs["stats"]["getUserStats"] | RouterOutputs["stats"]["getPlatformStats"];
export type ExtractStatsByType<T extends MediaType | null> = Extract<UserStatsResult, { mediaType: T }>;


// --- Admin Types ----------------------------------------------------------------------
type BookCurationInbox = RouterOutputs["admin"]["getBookCurationInbox"];

export type AdminMissingCoverMedia = RouterOutputs["admin"]["getMissingCovers"]["items"][number];
export type AdminBookMergeResult = RouterOutputs["admin"]["mergeBooks"];
export type AdminAuthorMergeResult = RouterOutputs["admin"]["mergeAuthors"];
export type AdminBookMergeItem = Extract<BookCurationInbox, { kind: "catalog" }>["items"][number];
export type AdminAuthorMergeSuggestion = Extract<BookCurationInbox, { kind: "author-merges" }>["items"][number];
export type AdminAuthorVariant = AdminAuthorMergeSuggestion["sources"][number];
export type AdminBookCurationEditItem = Extract<BookCurationInbox, { kind: "edits" }>["items"][number];
