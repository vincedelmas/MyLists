import {ne, not, sql} from "drizzle-orm";
import {booksImportItemSchema} from "@/server/domain/imports/media-import.schemas";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {defineServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {BOOKS_FIXED_DURATION_MIN, booksDefinition} from "@/shared/media-definitions/books.definition";
import {books, booksAuthors, booksGenre, booksList, booksTags} from "@/server/database/schema/media/books.schema";
import {reconcileBookCurationOnBookRemoval} from "@/server/domain/maintenance/book-curation-reconciliation";


export const MANUAL_BOOK_ID_PREFIX = "manual:";


export const isManualBookId = (apiId: string | number) => {
    return typeof apiId === "string" && apiId.startsWith(MANUAL_BOOK_ID_PREFIX);
};


const tables = {
    mediaTable: books,
    listTable: booksList,
    genreTable: booksGenre,
    tagTable: booksTags,
};


export const booksServerDefinition = defineServerMediaDefinition({
    shared: booksDefinition,
    listImport: { itemSchema: booksImportItemSchema },
    identity: {
        mediaType: MediaType.BOOKS,
        coverDirectory: "books-covers",
    },
    persistence: {
        tables,
        overrides: {
            title: booksList.customTitle,
            releaseDate: booksList.customReleaseDate,
            getLoggedTitle: (_media, state) => state.customTitle,
        },
        sortColumns: {
            redo: booksList.redo,
            pages: sql`COALESCE(${booksList.customPages}, ${books.pages})`,
        },
        continue: {
            previewCondition: not(sql`COALESCE(${booksList.customPages} > 0 AND COALESCE(${booksList.actualPage}, 0) = ${booksList.customPages}, 0)`),
            selectionExtras: {
                pages: booksList.customPages,
                actualPage: booksList.actualPage,
            },
        },
        filters: {
            langs: {
                optionsTable: booksList,
                filterColumn: booksList.customLanguage,
            },
            authors: {
                entityTable: booksAuthors,
                filterColumn: booksAuthors.name,
            },
        },
        listSelectionExtras: {
            redo: booksList.redo,
            pages: booksList.customPages,
            actualPage: booksList.actualPage,
        },
        categories: {
            [MediaCategory.CREATOR]: {
                matchExact: true,
                sourceTable: booksAuthors,
                nameColumn: booksAuthors.name,
                mediaIdColumn: booksAuthors.mediaId,
            },
        },
    },
    statistics: {
        allUsers: {
            totalSpecific: sql<number>`COALESCE(SUM(${booksList.total}), 0)`,
            timeSpent: sql<number>`COALESCE(SUM(${booksList.total} * ${BOOKS_FIXED_DURATION_MIN}), 0)`,
        },
        affinity: {
            langsStats: {
                metricIdCol: books.id,
                metricTable: booksList,
                mediaLinkCol: booksList.mediaId,
                metricNameCol: booksList.customLanguage,
                filters: [ne(booksList.status, Status.PLANNED)],
            },
            publishersStats: {
                metricIdCol: books.id,
                metricTable: booksList,
                mediaLinkCol: booksList.mediaId,
                metricNameCol: booksList.customPublisher,
                filters: [ne(booksList.status, Status.PLANNED)],
            },
            authorsStats: {
                metricTable: booksAuthors,
                mediaLinkCol: booksList.mediaId,
                metricNameCol: booksAuthors.name,
                metricIdCol: booksAuthors.mediaId,
                filters: [ne(booksList.status, Status.PLANNED)],
            },
        },
    },
    policy: {
        onBeforeCatalogDelete: reconcileBookCurationOnBookRemoval,
        canRefresh: (media) => isManualBookId(media.apiId)
            ? "Manually added books do not have Google Books metadata to refresh."
            : null,
        editableFields: ["name", "releaseDate", "pages", "language", "publishers", "synopsis", "lockStatus", "authors", "imageCover"],
        progressTotals: (state) => ({
            totalRedo: state?.redo ?? 0,
            totalSpecific: state?.total ?? 0,
            timeSpent: (state?.total ?? 0) * BOOKS_FIXED_DURATION_MIN,
        }),
    },
    ingestion: {
        defaultPages: 250,
        externalApiSource: ApiProviderType.BOOKS,
    },
    attribution: {
        name: "GoogleBooks",
        mediaUrl: "https://books.google.com/books?id=",
    },
    snapshot: {
        columns: {
            redo: "l.redo",
            title: "l.custom_title",
            progress_total: "l.total",
            page_count: "l.custom_pages",
            language: "l.custom_language",
            current_page: "l.actual_page",
            release_date: "l.custom_release_date",
        },
        people: [{ table: "books_authors", role: "author" }],
        attributes: [{ column: "custom_publisher", role: "publisher", fromList: true }],
        activityTitleSql: "COALESCE((SELECT custom_title FROM src.books_list WHERE user_id = a.user_id AND media_id = a.media_id), (SELECT name FROM src.books WHERE id = a.media_id))",
    },
});


export type BookServerDefinition = typeof booksServerDefinition;
