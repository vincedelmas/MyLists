import type {AppRouter} from "@/server/rpc/router";
import type {InferRouterOutputs} from "@orpc/server";
import type {MediaType} from "@/shared/utils/enums";


export type RouterOutputs = InferRouterOutputs<AppRouter>;


// --- Inferred RPC Output Types --------------------------------------------------------
type ProfileOutput = RouterOutputs["profile"]["get"];
type HofOutput = RouterOutputs["stats"]["getHallOfFame"];
type MediaListOutput = RouterOutputs["lists"]["getMediaList"];
type MediaDetailsOutput = RouterOutputs["media"]["getDetails"];
type ProfileSummaryOutput = RouterOutputs["profile"]["getSummary"];
type MediaListMap = {
    [T in MediaType]: Extract<MediaListOutput, { mediaType: T }>;
};
type MediaDetailsMap = {
    [T in MediaType]: Extract<MediaDetailsOutput, { mediaType: T }>;
};

export type HistoryOptionsType = RouterOutputs["userMedia"]["getHistory"];
export type ProfileHeaderOptionsType = RouterOutputs["profile"]["getHeader"];

export type AchSummary = AchPageData["summary"];
export type AchCard = AchPageData["items"][number];
export type AchPageData = RouterOutputs["achievements"]["getUserPage"];

export type HofUserRank = HofOutput["userRanks"];
export type HofUserData = HofOutput["items"][number];
export type TasteMatch = NonNullable<RouterOutputs["social"]["getTasteMatches"]["featuredMatch"]>;


// --- User Media Details Types ---------------------------------------------------------
export type UserMedia = NonNullable<MediaDetailsOutput["userMedia"]>;
export type ExtractUserMediaByType<T extends MediaType> = NonNullable<MediaDetailsMap[T]["userMedia"]>;


// --- Media Details Types --------------------------------------------------------------
export type MediaDetails = MediaDetailsOutput["media"];
export type MediaFollowsDetails = MediaDetailsOutput["followsData"];
export type ExtractMediaDetailsByType<T extends MediaType> = MediaDetailsMap[T]["media"];


// --- Follows List Types ---------------------------------------------------------------
export type ExtractFollowByType<T extends MediaType> = MediaDetailsMap[T]["followsData"][number];


// --- Media List Types -----------------------------------------------------------------
export type ListPagination = MediaListOutput["results"]["pagination"];
export type UserMediaItem = MediaListOutput["results"]["items"][number];
export type ExtractListByType<T extends MediaType> = MediaListMap[T]["results"]["items"][number];


// --- Profile Types --------------------------------------------------------------------
export type UserFollowsType = ProfileOutput["userFollows"];
export type AchievementsType = ProfileOutput["achievements"];
export type UserDataType = ProfileHeaderOptionsType["userData"];
export type PerMediaSummaryType = ProfileSummaryOutput["perMediaSummary"];
export type UserUpdateType = RouterOutputs["profile"]["getRecentFeed"][number];
export type MediaGlobalSummaryType = ProfileSummaryOutput["mediaGlobalSummary"];


// --- Stats & Recap Types --------------------------------------------------------------
export type YearRecap = RouterOutputs["stats"]["getYearRecap"];
export type ExtractStatsByType<T extends MediaType | null> = Extract<UserStatsResult, { mediaType: T }>;
export type UserStatsResult = RouterOutputs["stats"]["getUserStats"] | RouterOutputs["stats"]["getPlatformStats"];


// --- List, Collections & Dynamic Lists Types ------------------------------------------
export type CollectionDetailsReadData = RouterOutputs["collections"]["getDetails"];
export type CollectionSummaryData = RouterOutputs["collections"]["getCommunity"]["items"][number];

export type ContinueData = RouterOutputs["lists"]["getContinue"];
export type ContinueItem = ContinueData["items"][number];

export type DynamicListRecord = RouterOutputs["dynamicLists"]["getAll"][number];
export type DynamicListSummary = RouterOutputs["dynamicLists"]["previewSummary"];

export type ProfilePinsData = RouterOutputs["profile"]["getPins"];

export type SharedListData = RouterOutputs["sharedLinks"]["getList"];
export type OwnSharedLinkItem = RouterOutputs["sharedLinks"]["getOwn"][number];

export type UserImportJob = RouterOutputs["imports"]["getAll"][number];
export type ImportJobItemsData = RouterOutputs["imports"]["getItems"];
export type ImportJobItem = ImportJobItemsData["items"][number];


// --- Admin Types ----------------------------------------------------------------------
type BookCurationInbox = RouterOutputs["admin"]["getBookCurationInbox"];

export type AdminBookCurationData = BookCurationInbox;
export type AdminUser = AdminUsersData["items"][number];
export type AdminImportJob = AdminImportsData["items"][number];
export type AdminUsersData = RouterOutputs["admin"]["getUsers"];
export type AdminImportsData = RouterOutputs["admin"]["getImports"];
export type AdminLogFilesData = RouterOutputs["admin"]["listLogFiles"];
export type AdminBookMergeResult = RouterOutputs["admin"]["mergeBooks"];
export type AdminAuthorMergeResult = RouterOutputs["admin"]["mergeAuthors"];
export type AdminMissingCoverMedia = AdminMissingCoversData["items"][number];
export type AdminAuthorVariant = AdminAuthorMergeSuggestion["sources"][number];
export type AdminMissingCoversData = RouterOutputs["admin"]["getMissingCovers"];
export type AdminApiRequestsData = RouterOutputs["admin"]["getApiMonitoringStats"];
export type AdminMediaRefreshData = RouterOutputs["admin"]["getMediaRefreshStats"];
export type AdminUpdateHistoryData = RouterOutputs["admin"]["getAllUpdatesHistory"];
export type AdminUserOverview = RouterOutputs["admin"]["getOverview"]["recentUsers"];
export type AdminInactiveAccountsData = RouterOutputs["admin"]["getInactiveAccountDeletions"];
export type AdminBookMergeItem = Extract<BookCurationInbox, { kind: "catalog" }>["items"][number];
export type AdminBookCurationEditItem = Extract<BookCurationInbox, { kind: "edits" }>["items"][number];
export type AdminAuthorMergeSuggestion = Extract<BookCurationInbox, { kind: "author-merges" }>["items"][number];
