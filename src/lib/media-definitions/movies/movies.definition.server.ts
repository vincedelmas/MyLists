import {getTableColumns, ne, sql} from "drizzle-orm";
import {getMediaSortLabel} from "@/lib/utils/media/sorting";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/lib/utils/enums";
import {moviesImportItemSchema} from "@/lib/server/domain/media/movies/movies.types";
import {defineMediaFilterDefinitions} from "@/lib/server/domain/media/base/media-filters.queries";
import {MOVIES_FALLBACK_DURATION, moviesDefinition} from "@/lib/media-definitions/movies/movies.definition";
import {createMediaListSorts, getCommonMediaSortColumns} from "@/lib/server/domain/media/base/media-sorting.queries";
import {movies, moviesActors, moviesGenre, moviesList, moviesTags} from "@/lib/server/database/schema/media/movies.schema";
import {defineAffinityDefinitions, defineServerMediaDefinition} from "@/lib/media-definitions/base/media.definition.server";


const tables = {
    mediaTable: movies,
    listTable: moviesList,
    genreTable: moviesGenre,
    tagTable: moviesTags,
};


const sortColumns = {
    ...getCommonMediaSortColumns(tables),
    redo: moviesList.redo,
    providerRating: movies.voteAverage,
};


export const moviesServerDefinition = defineServerMediaDefinition({
    listImport: { itemSchema: moviesImportItemSchema },
    identity: {
        mediaType: MediaType.MOVIES,
        coverDirectory: "movies-covers",
    },
    repository: {
        sortColumns,
        filters: defineMediaFilterDefinitions(moviesDefinition, tables, {
            actors: {
                searchable: true,
                entityTable: moviesActors,
                filterColumn: moviesActors.name,
            },
            langs: {
                filterColumn: movies.originalLanguage,
            },
            directors: {
                searchable: true,
                filterColumn: movies.directorName,
            },
        }),
        tables,
        popularity: {
            eligibility: sql`${movies.voteCount} >= 1000`,
        },
        listQuery: {
            selection: {
                mediaName: movies.name,
                imageCover: movies.imageCover,
                ...getTableColumns(moviesList),
            },
            defaultSort: getMediaSortLabel(moviesDefinition, moviesDefinition.sorting.default),
            sorts: createMediaListSorts(moviesDefinition, sortColumns, movies.id),
        },
        communityActivity: {
            aggregates: {
                totalRedo: sql<number>`COALESCE(SUM(${moviesList.redo}), 0)`,
                totalSpecific: sql<number>`COALESCE(SUM(${moviesList.total}), 0)`,
            },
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
                getFilter: (name) => sql`${movies.id} IN (
                    SELECT id FROM movies WHERE director_name = ${name}
                    UNION ALL
                    SELECT id FROM movies WHERE instr(director_name, ',') > 0 AND director_name LIKE ${`%${name}%`}
                )`,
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
        affinity: defineAffinityDefinitions(moviesDefinition, {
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
        }),
    },
    service: {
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
});


export type MovieServerDefinition = typeof moviesServerDefinition;
