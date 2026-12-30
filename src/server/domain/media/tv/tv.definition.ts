import {not, notInArray, sql} from "drizzle-orm";
import type {EpsPerSeasonType} from "@/shared/types/media-common.types";
import {ApiProviderType, MediaCategory, MediaType, Status} from "@/shared/utils/enums";
import {animeImportItemSchema, seriesImportItemSchema} from "@/server/domain/imports/media-import.schemas";
import {ANIME_FALLBACK_DURATION, SERIES_FALLBACK_DURATION, animeDefinition, seriesDefinition} from "@/shared/media-definitions/tv.definition";
import {createCommaSplitCategoryFilter, defineServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import {
    anime, animeActors, animeEpisodesPerSeason, animeGenre, animeList, animeListSeasons, animeNetwork, animeTags,
    series, seriesActors, seriesEpisodesPerSeason, seriesGenre, seriesList, seriesListSeasons, seriesNetwork, seriesTags,
} from "@/server/database/schema/media/tv.schema";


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

const TV_EXPORT_OMIT_KEYS = ["redo", "total", "rating", "currentSeason", "currentEpisode"] as const;

const TV_SNAPSHOT_COLUMNS = {
    redo: "l.redo",
    progress_total: "l.total",
    duration_minutes: "m.duration",
    language: "m.original_language",
    catalog_rating: "m.vote_average",
    total_seasons: "m.total_seasons",
    original_title: "m.original_name",
    catalog_vote_count: "m.vote_count",
    total_episodes: "m.total_episodes",
    current_season: "l.current_season",
    current_episode: "l.current_episode",
} as const;


const createTvSharedParts = <TTables extends typeof animeTables | typeof seriesTables>(
    mediaType: typeof MediaType.ANIME | typeof MediaType.SERIES,
    tables: TTables,
    defaultDuration: number,
    minPopularityVotes: number,
) => {
    const { mediaTable, listTable, actorTable, networkTable, epsPerSeasonTable } = tables;

    return {
        overrides: {
            originalName: mediaTable.originalName,
            durationColumn: mediaTable.duration,
        },
        sortColumns: {
            redo: listTable.redo,
            providerRating: mediaTable.voteAverage,
        },
        baseFilters: {
            actors: {
                entityTable: actorTable,
                filterColumn: actorTable.name,
            },
            networks: {
                entityTable: networkTable,
                filterColumn: networkTable.name,
            },
            creators: {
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
        popularity: {
            eligibility: sql`${mediaTable.voteCount} >= ${minPopularityVotes}`,
        },
        listSelectionExtras: {
            redo: listTable.redo,
            currentSeason: listTable.currentSeason,
            currentEpisode: listTable.currentEpisode,
        },
        continue: {
            previewCondition: not(sql`EXISTS (
                SELECT 1 FROM ${epsPerSeasonTable}
                WHERE ${epsPerSeasonTable.mediaId} = ${mediaTable.id}
                    AND ${epsPerSeasonTable.season} = (SELECT MAX(s.season) FROM ${epsPerSeasonTable} s WHERE s.media_id = ${mediaTable.id})
                    AND ${epsPerSeasonTable.season} = ${listTable.currentSeason}
                    AND ${epsPerSeasonTable.episodes} > 0
                    AND ${epsPerSeasonTable.episodes} = ${listTable.currentEpisode}
            )`),
            selectionExtras: {
                duration: mediaTable.duration,
                currentSeason: listTable.currentSeason,
                currentEpisode: listTable.currentEpisode,
                epsPerSeason: sql`(
                    SELECT
                        json_group_array(json_object(
                            'season', ${epsPerSeasonTable.season},
                            'episodes', ${epsPerSeasonTable.episodes}
                        ))
                    FROM ${epsPerSeasonTable}
                    WHERE ${epsPerSeasonTable.mediaId} = ${mediaTable.id}
                )`.mapWith((value): EpsPerSeasonType[] => JSON.parse(String(value))),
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
            },
        },
        allUsersStats: {
            needsMediaJoin: true,
            totalSpecific: sql<number>`COALESCE(SUM(${listTable.total}), 0)`,
            timeSpent: sql<number>`COALESCE(SUM(${listTable.total} * ${mediaTable.duration}), 0)`,
        },
        policy: {
            editableFields: TV_EDITABLE_FIELDS,
            exportOmitKeys: TV_EXPORT_OMIT_KEYS,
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
        snapshot: {
            columns: TV_SNAPSHOT_COLUMNS,
            people: [
                { table: `${mediaType}_actors`, role: "actor" },
                { column: "created_by", role: "creator" },
            ],
            attributes: [
                { table: `${mediaType}_network`, role: "network" },
                { column: "origin_country", role: "country" },
                { column: "prod_status", role: "production_status" },
            ],
            extraTables: [{
                table: "seasons" as const,
                sql: `SELECT l.user_id AS profile_id, '${mediaType}' AS media_type, l.media_id,
                    r.season, r.rating, r.redo, e.episodes AS episode_count
                    FROM src.${mediaType}_list l
                    JOIN src.${mediaType}_list_seasons r ON r.list_id = l.id
                    LEFT JOIN src.${mediaType}_episodes_per_season e ON e.media_id = l.media_id AND e.season = r.season
                    WHERE l.user_id = $userId`,
            }],
        },
    };
};


const animeParts = createTvSharedParts(MediaType.ANIME, animeTables, ANIME_FALLBACK_DURATION, 50);

export const animeServerDefinition = defineServerMediaDefinition({
    shared: animeDefinition,
    listImport: { itemSchema: animeImportItemSchema },
    identity: { mediaType: MediaType.ANIME, coverDirectory: "anime-covers" },
    persistence: {
        tables: animeTables,
        continue: animeParts.continue,
        overrides: animeParts.overrides,
        filters: animeParts.baseFilters,
        popularity: animeParts.popularity,
        categories: animeParts.categories,
        sortColumns: animeParts.sortColumns,
        listSelectionExtras: animeParts.listSelectionExtras,
    },
    statistics: {
        allUsers: animeParts.allUsersStats,
        affinity: animeParts.baseAffinities,
    },
    policy: animeParts.policy,
    snapshot: animeParts.snapshot,
    ingestion: animeParts.ingestion,
    attribution: animeParts.attribution,
});


const seriesParts = createTvSharedParts(MediaType.SERIES, seriesTables, SERIES_FALLBACK_DURATION, 300);

export const seriesServerDefinition = defineServerMediaDefinition({
    shared: seriesDefinition,
    listImport: { itemSchema: seriesImportItemSchema },
    identity: { mediaType: MediaType.SERIES, coverDirectory: "series-covers" },
    persistence: {
        tables: seriesTables,
        continue: seriesParts.continue,
        overrides: seriesParts.overrides,
        popularity: seriesParts.popularity,
        categories: seriesParts.categories,
        sortColumns: seriesParts.sortColumns,
        listSelectionExtras: seriesParts.listSelectionExtras,
        filters: {
            ...seriesParts.baseFilters,
            langs: { filterColumn: series.originalLanguage },
            countries: { filterColumn: series.originCountry },
        },
    },
    statistics: {
        allUsers: seriesParts.allUsersStats,
        affinity: {
            ...seriesParts.baseAffinities,
            langsStats: {
                metricTable: series,
                metricIdCol: series.id,
                mediaLinkCol: seriesList.mediaId,
                metricNameCol: series.originalLanguage,
                filters: [notInArray(seriesList.status, [Status.RANDOM, Status.PLANNED])],
            },
        },
    },
    policy: seriesParts.policy,
    snapshot: seriesParts.snapshot,
    ingestion: seriesParts.ingestion,
    attribution: seriesParts.attribution,
});


export type AnimeServerDefinition = typeof animeServerDefinition;
export type SeriesServerDefinition = typeof seriesServerDefinition;
