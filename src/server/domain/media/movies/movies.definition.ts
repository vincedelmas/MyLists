import {ne, sql} from "drizzle-orm";
import {moviesImportItemSchema} from "@/server/domain/imports/media-import.schemas";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {MOVIES_FALLBACK_DURATION, moviesDefinition} from "@/shared/media-definitions/movies.definition";
import {movies, moviesActors, moviesGenre, moviesList, moviesTags} from "@/server/database/schema/media/movies.schema";
import {createCommaSplitCategoryFilter, defineServerMediaDefinition} from "@/server/domain/media/base/media.definition";


const tables = {
    mediaTable: movies,
    listTable: moviesList,
    genreTable: moviesGenre,
    tagTable: moviesTags,
};


export const moviesServerDefinition = defineServerMediaDefinition({
    shared: moviesDefinition,
    listImport: { itemSchema: moviesImportItemSchema },
    identity: {
        mediaType: MediaType.MOVIES,
        coverDirectory: "movies-covers",
    },
    persistence: {
        tables,
        continue: null,
        overrides: {
            originalName: movies.originalName,
            durationColumn: movies.duration,
        },
        sortColumns: {
            redo: moviesList.redo,
            providerRating: movies.voteAverage,
        },
        filters: {
            actors: {
                entityTable: moviesActors,
                filterColumn: moviesActors.name,
            },
            langs: {
                filterColumn: movies.originalLanguage,
            },
            directors: {
                filterColumn: movies.directorName,
            },
        },
        popularity: {
            eligibility: sql`${movies.voteCount} >= 1000`,
        },
        listSelectionExtras: {
            redo: moviesList.redo,
        },
        categories: {
            [MediaCategory.LANGUAGE]: {
                matchExact: true,
                sourceTable: movies,
                mediaIdColumn: movies.id,
                nameColumn: movies.originalLanguage,
            },
            [MediaCategory.ACTOR]: {
                matchExact: true,
                sourceTable: moviesActors,
                nameColumn: moviesActors.name,
                mediaIdColumn: moviesActors.mediaId,
            },
            [MediaCategory.CREATOR]: {
                sourceTable: movies,
                mediaIdColumn: movies.id,
                nameColumn: movies.directorName,
                getFilter: createCommaSplitCategoryFilter(movies.id, "movies", "director_name"),
            },
            [MediaCategory.COMPOSITOR]: {
                sourceTable: movies,
                mediaIdColumn: movies.id,
                nameColumn: movies.compositorName,
            },
        },
    },
    statistics: {
        allUsers: {
            needsMediaJoin: true,
            timeSpent: sql<number>`
                COALESCE(SUM(CASE
                    WHEN ${moviesList.status} = ${Status.COMPLETED} THEN (1 + ${moviesList.redo}) * ${movies.duration}
                    ELSE 0
                END), 0)
            `,
            totalSpecific: sql<number>`
                COALESCE(SUM(CASE
                    WHEN ${moviesList.status} = ${Status.COMPLETED} THEN 1 + ${moviesList.redo}
                    ELSE 0
                END), 0)
            `,
        },
        affinity: {
            langsStats: {
                metricTable: movies,
                metricIdCol: movies.id,
                mediaLinkCol: moviesList.mediaId,
                metricNameCol: movies.originalLanguage,
                filters: [ne(moviesList.status, Status.PLANNED)],
            },
            directorsStats: {
                metricTable: movies,
                metricIdCol: movies.id,
                mediaLinkCol: moviesList.mediaId,
                metricNameCol: movies.directorName,
                filters: [ne(moviesList.status, Status.PLANNED)],
            },
            actorsStats: {
                metricTable: moviesActors,
                metricNameCol: moviesActors.name,
                mediaLinkCol: moviesList.mediaId,
                metricIdCol: moviesActors.mediaId,
                filters: [ne(moviesList.status, Status.PLANNED)],
            },
        },
    },
    policy: {
        editableFields: [
            "originalName", "name", "directorName", "releaseDate", "duration", "synopsis",
            "budget", "revenue", "tagline", "originalLanguage", "lockStatus", "homepage",
            "imageCover",
        ],
        progressTotals: (state, media) => ({
            totalRedo: state?.redo ?? 0,
            totalSpecific: state?.total ?? 0,
            timeSpent: (state?.total ?? 0) * media.duration,
        }),
    },
    ingestion: {
        defaultDuration: MOVIES_FALLBACK_DURATION,
        externalApiSource: ApiProviderType.TMDB,
        limits: {
            genres: 5,
            actors: 5,
        },
        refresh: {
            staleAfterDays: 2,
            lockAfterMonths: 6,
            releaseGraceMonths: 6,
        },
    },
    attribution: {
        name: "TMDB",
        mediaUrl: "https://www.themoviedb.org/movie/",
    },
    snapshot: {
        columns: {
            redo: "l.redo",
            budget: "m.budget",
            revenue: "m.revenue",
            progress_total: "l.total",
            duration_minutes: "m.duration",
            language: "m.original_language",
            catalog_rating: "m.vote_average",
            original_title: "m.original_name",
            catalog_vote_count: "m.vote_count",
        },
        people: [
            { table: "movies_actors", role: "actor" },
            { column: "director_name", role: "director" },
            { column: "compositor_name", role: "composer" },
        ],
        attributes: [],
    },
});


export type MovieServerDefinition = typeof moviesServerDefinition;
