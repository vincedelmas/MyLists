import {ne, not, sql} from "drizzle-orm";
import {mangaImportItemSchema} from "@/server/domain/imports/media-import.schemas";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {defineServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {MANGA_FIXED_DURATION_MIN, mangaDefinition} from "@/shared/media-definitions/manga.definition";
import {manga, mangaAuthors, mangaGenre, mangaList, mangaTags} from "@/server/database/schema/media/manga.schema";


const tables = {
    mediaTable: manga,
    listTable: mangaList,
    genreTable: mangaGenre,
    tagTable: mangaTags,
};


export const mangaServerDefinition = defineServerMediaDefinition({
    shared: mangaDefinition,
    listImport: { itemSchema: mangaImportItemSchema },
    identity: {
        mediaType: MediaType.MANGA,
        coverDirectory: "manga-covers",
    },
    persistence: {
        tables,
        overrides: {
            originalName: manga.originalName,
        },
        sortColumns: {
            redo: mangaList.redo,
            chapters: manga.chapters,
            providerRating: manga.voteAverage,
        },
        continue: {
            previewCondition: not(sql`COALESCE(${manga.chapters} > 0 AND ${mangaList.currentChapter} = ${manga.chapters}, 0)`),
            selectionExtras: {
                chapters: manga.chapters,
                currentChapter: mangaList.currentChapter,
            },
        },
        filters: {
            authors: {
                entityTable: mangaAuthors,
                filterColumn: mangaAuthors.name,
            },
            publishers: {
                filterColumn: manga.publishers,
            },
        },
        popularity: {
            eligibility: sql`${manga.voteCount} >= 5000`,
        },
        listSelectionExtras: {
            redo: mangaList.redo,
            chapters: manga.chapters,
            currentChapter: mangaList.currentChapter,
        },
        categories: {
            [MediaCategory.CREATOR]: {
                matchExact: true,
                sourceTable: mangaAuthors,
                nameColumn: mangaAuthors.name,
                mediaIdColumn: mangaAuthors.mediaId,
            },
            [MediaCategory.PUBLISHER]: {
                sourceTable: manga,
                mediaIdColumn: manga.id,
                nameColumn: manga.publishers,
            },
        },
    },
    statistics: {
        allUsers: {
            timeSpent: sql<number>`COALESCE(SUM(${mangaList.total} * ${MANGA_FIXED_DURATION_MIN}), 0)`,
            totalSpecific: sql<number>`COALESCE(SUM(${mangaList.total}), 0)`,
        },
        affinity: {
            publishersStats: {
                metricTable: manga,
                metricNameCol: manga.publishers,
                metricIdCol: manga.id,
                mediaLinkCol: mangaList.mediaId,
                filters: [ne(mangaList.status, Status.PLANNED)],
            },
            authorsStats: {
                metricTable: mangaAuthors,
                metricNameCol: mangaAuthors.name,
                metricIdCol: mangaAuthors.mediaId,
                mediaLinkCol: mangaList.mediaId,
                filters: [ne(mangaList.status, Status.PLANNED)],
            },
        },
    },
    policy: {
        editableFields: [
            "name", "releaseDate", "chapters", "publishers", "synopsis", "lockStatus",
            "imageCover", "genres",
        ],
        progressTotals: (state) => ({
            totalRedo: state?.redo ?? 0,
            totalSpecific: state?.total ?? 0,
            timeSpent: (state?.total ?? 0) * MANGA_FIXED_DURATION_MIN,
        }),
    },
    ingestion: {
        externalApiSource: ApiProviderType.MANGA,
        limits: {
            authors: 2,
        },
        refresh: {
            staleAfterDays: 6,
            activeProdStatuses: ["Publishing", "On Hiatus"],
        },
    },
    attribution: {
        name: "MyAnimeList",
        mediaUrl: "https://myanimelist.net/manga/",
    },
    snapshot: {
        columns: {
            redo: "l.redo",
            volume_count: "m.volumes",
            progress_total: "l.total",
            chapter_count: "m.chapters",
            catalog_rating: "m.vote_average",
            original_title: "m.original_name",
            catalog_vote_count: "m.vote_count",
            current_chapter: "l.current_chapter",
        },
        people: [{ table: "manga_authors", role: "author" }],
        attributes: [
            { column: "publishers", role: "publisher" },
            { column: "prod_status", role: "production_status" },
        ],
    },
});


export type MangaServerDefinition = typeof mangaServerDefinition;
