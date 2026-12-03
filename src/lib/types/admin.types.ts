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
};


export type AdminAuthorMergeSuggestion = {
    id: number;
    createdAt: string;
    targetName: string;
    reason: string | null;
    targetBookCount: number;
    sources: AdminAuthorVariant[];
};


export type AdminBookCoverSuggestion = {
    id: number;
    bookId: number;
    imageUrl: string;
    createdAt: string;
    width: number | null;
    height: number | null;
    reason: string | null;
    book: AdminBookMergeItem;
};


export type AdminBookCurationCatalogHealth = {
    totalBooks: number;
    reviewedBooks: number;
    booksWithCovers: number;
    booksWithGenres: number;
    booksWithSynopsis: number;
};


export type AdminBookCurationEditItem = {
    id: number;
    bookId: number;
    createdAt: string;
    synopsisUpdated: boolean;
    book: AdminBookMergeItem;
    nextGenres: string[] | null;
    nextSynopsis: string | null;
    previousGenres: string[] | null;
    previousSynopsis: string | null;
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
