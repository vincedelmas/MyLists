import type {MediaType} from "@/lib/utils/enums";


type MediaRefreshRange = "30d" | "90d" | "1y" | "all";
type ApiMonitoringRange = "24h" | "7d" | "30d" | "90d" | "all";


export type AdminMediaRefreshStatsParams = {
    recentPage?: number;
    topRange?: MediaRefreshRange;
    dailyRange?: MediaRefreshRange;
};


export type AdminApiMonitoringParams = {
    range?: ApiMonitoringRange;
    dailyRange?: Exclude<ApiMonitoringRange, "24h">;
};


export type AdminMissingCoverMedia = {
    name: string;
    mediaId: number;
    mediaType: MediaType;
    authors: string | null;
    releaseDate: string | null;
};


export type AdminBookMergeItem = {
    id: number;
    name: string;
    apiId: string;
    pages: number;
    usersCount: number;
    imageCover: string;
    authors: string | null;
    language: string | null;
    publishers: string | null;
    releaseDate: string | null;
};


export type AdminBookMergePreview = {
    movedActivities: number;
    mergedActivities: number;
    movedListEntries: number;
    movedCollectionItems: number;
    overlappingUsers: { id: number; name: string }[];
};


export type AdminBookMergeSuggestion = {
    id: number;
    reason: string;
    createdAt: string;
    targetBookId: number;
    books: AdminBookMergeItem[];
};


export type AdminAuthorVariant = {
    name: string;
    bookCount: number;
    sampleBooks?: string[];
};


export type AdminAuthorMergeSuggestion = {
    id: number;
    reason: string;
    createdAt: string;
    targetName: string;
    targetBookCount: number;
    targetSampleBooks: string[];
    sources: AdminAuthorVariant[];
};


export type AdminBookCoverSuggestion = {
    id: number;
    bookId: number;
    imageUrl: string;
    createdAt: string;
    reason: string | null;
    book: AdminBookMergeItem;
};


export type AdminBookCurationReviewProgress = {
    totalBooks: number;
    reviewedBooks: number;
    dismissedSuggestions: number;
};


export type AdminBookMergeResult = {
    targetBookId: number;
    mergedBookCount: number;
    movedListEntries: number;
    duplicateListEntriesRemoved: number;
};


export type AdminAuthorMergeResult = {
    targetName: string;
    mergedAuthorCount: number;
    updatedBooksCount: number;
};
