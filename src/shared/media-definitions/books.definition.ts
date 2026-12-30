import * as z from "zod";
import {PROGRESS_MAX} from "@/shared/utils/constants";
import {mediaFilterNamesSchema} from "@/shared/schemas/common.schema";
import {defineMediaDefinition} from "@/shared/media-definitions/base/media.definition";
import {ApiProviderType, MediaCategory, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {commonEditableFields, metadataTextSchema, metadataIntegerSchema} from "@/shared/media-definitions/base/media-metadata";
import {createCommonUpdateSchemas, pageUpdateSchema, scalarRatingUpdateSchema, scalarRedoUpdateSchema} from "@/shared/media-definitions/base/media-updates";


export const BOOK_MAX_GENRES = 4;

export const BOOKS_FIXED_DURATION_MIN = 1.7;

export const BOOK_GENRES = [
    "Action & Adventure", "Biography", "Chick lit", "Children", "Classic", "Crime", "Drama",
    "Dystopian", "Essay", "Fantastic", "Fantasy", "Historical Fiction", "History", "Humor", "Horror",
    "Literary Novel", "Memoirs", "Mystery", "Paranormal", "Philosophy", "Poetry", "Romance", "Science",
    "Science-Fiction", "Short story", "Suspense", "Testimony", "Thriller", "Western", "Young adult",
] as const;


const bookMetadataSchema = z.strictObject({
    ...commonEditableFields,
    language: metadataTextSchema,
    publishers: metadataTextSchema,
    authors: z.string().optional(),
    pages: metadataIntegerSchema.optional(),
});


const BOOK_STATUSES = [Status.IN_PROGRESS, Status.COMPLETED, Status.ON_HOLD, Status.DROPPED, Status.PLANNED] as const;

const bookUpdatePayloadSchema = z.discriminatedUnion("type", [
    ...createCommonUpdateSchemas(MediaType.BOOKS, BOOK_STATUSES),
    scalarRatingUpdateSchema,
    scalarRedoUpdateSchema,
    pageUpdateSchema,
]);


export const booksDefinition = defineMediaDefinition({
    alwaysActive: false,
    supportsWcf: false,
    supportsTrends: false,
    releaseNotifications: false,
    refresh: { managerOnly: true, bulk: false },
    metadataSchema: bookMetadataSchema,
    updatePayloadSchema: bookUpdatePayloadSchema,
    redo: { verb: "Re-read", suffix: "x" },
    statuses: BOOK_STATUSES,
    filters: {
        personalMetadata: ["langs"],
        searchableMetadata: ["authors"],
        multiValueMetadata: ["authors"],
        metadata: {
            langs: mediaFilterNamesSchema,
            authors: mediaFilterNamesSchema,
        },
    },
    continue: {
        getUpdate: (state: { actualPage: number | null; pages: number }) => {
            const value = state.actualPage ?? 0;
            const nextPage = Math.min(value + 10, state.pages, PROGRESS_MAX);

            if (nextPage > value) {
                return { type: UpdateType.PAGE, actualPage: nextPage };
            }
            return state.pages > 0 && value === state.pages
                ? { type: UpdateType.STATUS, status: Status.COMPLETED }
                : null;
        },
    },
    sorting: {
        default: "title_asc",
        options: [
            "title_asc", "title_desc", "rating_highest", "rating_lowest", "release_newest", "release_oldest",
            "added_newest", "added_oldest", "modified_newest", "modified_oldest", "redo_highest", "pages_highest", "pages_lowest",
        ],
        labels: {
            redo_highest: "Re-Read",
            release_newest: "Published Date +",
            release_oldest: "Published Date -",
        },
    },
    identity: {
        mediaType: MediaType.BOOKS,
    },
    externalSearch: {
        provider: ApiProviderType.BOOKS,
    },
    terminology: {
        entry: {
            plural: "books",
            singular: "book",
        },
    },
    progress: {
        inputStep: 1,
        activitySummary: "units",
        unit: {
            short: "p.",
            plural: "pages",
            singular: "page",
            long: "Pages Read",
        },
        timing: {
            kind: "fixed",
            minutesPerUnit: BOOKS_FIXED_DURATION_MIN,
        },
    },
    statistics: {
        affinities: [
            { key: "authorsStats", label: "Authors", category: MediaCategory.CREATOR },
            { key: "genresStats", label: "Genres", category: MediaCategory.GENRE },
            { key: "publishersStats", label: "Publishers" },
            { key: "langsStats", label: "Languages", format: "language" },
        ],
        repeat: {
            label: "Rereads",
            rateLabel: "Reread rate",
        },
        timeComparison: {
            secondaryHours: 2,
            referenceHours: 5.5,
            referenceLabel: "reads of Harry Potter and the Philosopher’s Stone",
            secondaryLabel: "cups of tea gone cold, at one every two reading hours",
        },
        progress: {
            redoLabel: "books re-read",
            totalSpecificLabel: "Total Pages Read",
        },
        durationDistribution: {
            unit: "p.",
            rangeMode: "integer",
            label: "Pages Distribution",
        },
    },
});
