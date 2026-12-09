import type * as z from "zod";
import type {MediaType} from "@/lib/utils/enums";
import type {adminApiMonitoringSchema, adminRefreshSchema} from "@/lib/schemas/admin.schema";


export type AdminMediaRefreshStatsParams = Partial<z.infer<typeof adminRefreshSchema>>;
export type AdminApiMonitoringParams = Partial<z.infer<typeof adminApiMonitoringSchema>>;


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


export type AdminBookCurationCatalogHealth = {
    totalBooks: number;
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
