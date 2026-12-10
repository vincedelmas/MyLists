import {getMediaSortLabel} from "@/lib/utils/media/sorting";
import {getTableColumns, not, notInArray, sql} from "drizzle-orm";
import type {EpsPerSeasonType} from "@/lib/types/media-common.types";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/lib/utils/enums";
import {animeImportItemSchema, seriesImportItemSchema} from "@/lib/server/domain/media/tv/tv.types";
import {defineMediaFilterDefinitions} from "@/lib/server/domain/media/base/media-filters.queries";
import {createMediaListSorts, getCommonMediaSortColumns} from "@/lib/server/domain/media/base/media-sorting.queries";
import {
    ANIME_FALLBACK_DURATION,
    SERIES_FALLBACK_DURATION,
    animeDefinition,
    seriesDefinition,
} from "@/lib/media-definitions/tv/tv.definition";
import {
    createCommaSplitCategoryFilter,
    defineAffinityDefinitions,
    defineServerMediaDefinition,
} from "@/lib/media-definitions/base/media.definition.server";
import {
    anime,
    animeActors,
    animeEpisodesPerSeason,
    animeGenre,
    animeList,
    animeListSeasons,
    animeNetwork,
    animeTags,
    series,
    seriesActors,
    seriesEpisodesPerSeason,
    seriesGenre,
    seriesList,
    seriesListSeasons,
    seriesNetwork,
    seriesTags,
} from "@/lib/server/database/schema/media/tv.schema";


const animeTables = {
    mediaTable: anime,
    tagTable: animeTags,
    listTable: animeList,
    genreTable: animeGenre,
    actorTable: animeActors,
    networkTable: animeNetwork,
    seasonStateTable: animeListSeasons,
    epsPerSeasonTable: animeEpisodesPerSeason,
};

const seriesTables = {
    mediaTable: series,
    tagTable: seriesTags,
    listTable: seriesList,
    genreTable: seriesGenre,
    actorTable: seriesActors,
    networkTable: seriesNetwork,
    seasonStateTable: seriesListSeasons,
    epsPerSeasonTable: seriesEpisodesPerSeason,
};

const TV_EDITABLE_FIELDS = [
    "name", "originalName", "releaseDate", "lastAirDate", "homepage", "createdBy",
    "duration", "originCountry", "originalLanguage", "prodStatus", "synopsis", "lockStatus", "imageCover",
] as const;

const postProcessCommaNames = (results: { name: string | null }[]) => Array.from(
    new Map(results
        .filter((item) => item.name)
        .flatMap((item) => item.name!.split(","))
        .map((name) => name.trim())
        .filter(Boolean)
        .map((name) => [name, { name }]),
    ).values(),
);


const createTvSharedParts = <TTables extends typeof animeTables | typeof seriesTables>(
    mediaType: typeof MediaType.ANIME | typeof MediaType.SERIES,
    tables: TTables,
    defaultDuration: number,
    minPopularityVotes: number,
) => {
    const { mediaTable, listTable, actorTable, networkTable, epsPerSeasonTable } = tables;
    const sortColumns = {
        ...getCommonMediaSortColumns(tables),
        redo: listTable.redo,
        providerRating: mediaTable.voteAverage,
    };

    return {
        sortColumns,
        baseFilters: {
            actors: {
                searchable: true,
                entityTable: actorTable,
                filterColumn: actorTable.name,
            },
            networks: {
                searchable: true,
                entityTable: networkTable,
                filterColumn: networkTable.name,
            },
            creators: {
                searchable: true,
                splitValues: true,
                filterColumn: mediaTable.createdBy,
            },
        },
        baseAffinities: {
            networksStats: {
                minRatingCount: 3,
                metricTable: networkTable,
                mediaLinkCol: listTable.mediaId,
                metricNameCol: networkTable.name,
                metricIdCol: networkTable.mediaId,
                filters: [notInArray(listTable.status, [Status.RANDOM, Status.PLANNED])],
            },
            actorsStats: {
                minRatingCount: 3,
                metricTable: actorTable,
                metricNameCol: actorTable.name,
                metricIdCol: actorTable.mediaId,
                mediaLinkCol: listTable.mediaId,
                filters: [notInArray(listTable.status, [Status.RANDOM, Status.PLANNED])],
            },
        },
        continuePreviewCondition: not(sql`EXISTS (
            SELECT 1 FROM ${epsPerSeasonTable}
            WHERE ${epsPerSeasonTable.mediaId} = ${mediaTable.id}
                AND ${epsPerSeasonTable.season} = (SELECT MAX(s.season) FROM ${epsPerSeasonTable} s WHERE s.media_id = ${mediaTable.id})
                AND ${epsPerSeasonTable.season} = ${listTable.currentSeason}
                AND ${epsPerSeasonTable.episodes} > 0
                AND ${epsPerSeasonTable.episodes} = ${listTable.currentEpisode}
        )`),
        popularity: {
            eligibility: sql`${mediaTable.voteCount} >= ${minPopularityVotes}`,
        },
        listSelection: {
            mediaName: mediaTable.name,
            duration: mediaTable.duration,
            imageCover: mediaTable.imageCover,
            epsPerSeason: sql`(
                SELECT
                    json_group_array(json_object(
                        'season', ${epsPerSeasonTable.season},
                        'episodes', ${epsPerSeasonTable.episodes}
                    ))
                FROM ${epsPerSeasonTable}
                WHERE ${epsPerSeasonTable.mediaId} = ${mediaTable.id}
            )`.mapWith((value): EpsPerSeasonType[] => JSON.parse(String(value))),
            ...getTableColumns(listTable),
        },
        communityActivity: {
            aggregates: {
                totalRedo: sql<number>`COALESCE(SUM(${listTable.redo}), 0)`,
                totalSpecific: sql<number>`COALESCE(SUM(${listTable.total}), 0)`,
            },
        },
        categories: {
            [MediaCategory.COUNTRY]: {
                matchExact: true,
                sourceTable: mediaTable,
                mediaIdColumn: mediaTable.id,
                nameColumn: mediaTable.originCountry,
            },
            [MediaCategory.LANGUAGE]: {
                matchExact: true,
                sourceTable: mediaTable,
                mediaIdColumn: mediaTable.id,
                nameColumn: mediaTable.originalLanguage,
            },
            [MediaCategory.ACTOR]: {
                matchExact: true,
                sourceTable: actorTable,
                nameColumn: actorTable.name,
                mediaIdColumn: actorTable.mediaId,
            },
            [MediaCategory.PLATFORM]: {
                matchExact: true,
                sourceTable: networkTable,
                nameColumn: networkTable.name,
                mediaIdColumn: networkTable.mediaId,
            },
            [MediaCategory.CREATOR]: {
                sourceTable: mediaTable,
                mediaIdColumn: mediaTable.id,
                nameColumn: mediaTable.createdBy,
                getFilter: createCommaSplitCategoryFilter(mediaTable.id, mediaType, "created_by"),
                postProcess: postProcessCommaNames,
            },
        },
        allUsersStats: {
            totalRedo: sql<number>`COALESCE(SUM(${listTable.redo}), 0)`,
            totalSpecific: sql<number>`COALESCE(SUM(${listTable.total}), 0)`,
            timeSpent: sql<number>`COALESCE(SUM(${listTable.total} * ${mediaTable.duration}), 0)`,
        },
        service: {
            editableFields: TV_EDITABLE_FIELDS,
            progressTotals: (state: { redo?: number; total?: number } | null, media: { duration: number }) => ({
                totalRedo: state?.redo ?? 0,
                totalSpecific: state?.total ?? 0,
                timeSpent: (state?.total ?? 0) * media.duration,
            }),
        },
        ingestion: {
            defaultDuration,
            externalApiSource: ApiProviderType.TMDB,
            limits: { genres: 5, actors: 5, writers: 2, networks: 2 },
            refresh: { staleAfterDays: 1 },
        } as const,
        attribution: {
            name: "TMDB",
            mediaUrl: "https://www.themoviedb.org/tv/",
        } as const,
    };
};


const animeParts = createTvSharedParts(MediaType.ANIME, animeTables, ANIME_FALLBACK_DURATION, 50);

export const animeServerDefinition = defineServerMediaDefinition({
    listImport: { itemSchema: animeImportItemSchema },
    identity: { mediaType: MediaType.ANIME, coverDirectory: "anime-covers" },
    repository: {
        tables: animeTables,
        sortColumns: animeParts.sortColumns,
        popularity: animeParts.popularity,
        categories: animeParts.categories,
        communityActivity: animeParts.communityActivity,
        continuePreviewCondition: animeParts.continuePreviewCondition,
        filters: defineMediaFilterDefinitions(animeDefinition, animeTables, animeParts.baseFilters),
        listQuery: {
            selection: animeParts.listSelection,
            sorts: createMediaListSorts(animeDefinition, animeParts.sortColumns, anime.id),
            defaultSort: getMediaSortLabel(animeDefinition, animeDefinition.sorting.default),
        },
    },
    statistics: {
        allUsers: animeParts.allUsersStats,
        affinity: defineAffinityDefinitions(animeDefinition, animeParts.baseAffinities),
    },
    service: animeParts.service,
    ingestion: animeParts.ingestion,
    attribution: animeParts.attribution,
});


const seriesParts = createTvSharedParts(MediaType.SERIES, seriesTables, SERIES_FALLBACK_DURATION, 300);

export const seriesServerDefinition = defineServerMediaDefinition({
    listImport: { itemSchema: seriesImportItemSchema },
    identity: { mediaType: MediaType.SERIES, coverDirectory: "series-covers" },
    repository: {
        tables: seriesTables,
        sortColumns: seriesParts.sortColumns,
        popularity: seriesParts.popularity,
        categories: seriesParts.categories,
        communityActivity: seriesParts.communityActivity,
        continuePreviewCondition: seriesParts.continuePreviewCondition,
        filters: defineMediaFilterDefinitions(seriesDefinition, seriesTables, {
            ...seriesParts.baseFilters,
            langs: { filterColumn: series.originalLanguage },
            countries: { filterColumn: series.originCountry },
        }),
        listQuery: {
            selection: seriesParts.listSelection,
            sorts: createMediaListSorts(seriesDefinition, seriesParts.sortColumns, series.id),
            defaultSort: getMediaSortLabel(seriesDefinition, seriesDefinition.sorting.default),
        },
    },
    statistics: {
        allUsers: seriesParts.allUsersStats,
        affinity: defineAffinityDefinitions(seriesDefinition, {
            ...seriesParts.baseAffinities,
            langsStats: {
                metricTable: series,
                metricIdCol: series.id,
                mediaLinkCol: seriesList.mediaId,
                metricNameCol: series.originalLanguage,
                filters: [notInArray(seriesList.status, [Status.RANDOM, Status.PLANNED])],
            },
        }),
    },
    service: seriesParts.service,
    ingestion: seriesParts.ingestion,
    attribution: seriesParts.attribution,
});


export type AnimeServerDefinition = typeof animeServerDefinition;
export type SeriesServerDefinition = typeof seriesServerDefinition;
