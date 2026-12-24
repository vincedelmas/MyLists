import {sql} from "drizzle-orm";
import {REDO_MAX} from "@/shared/utils/constants";
import {MediaType, type TvMediaType} from "@/shared/utils/enums";
import {check, index, integer, primaryKey, real, snakeCase, text, uniqueIndex} from "drizzle-orm/sqlite-core";
import {
    commonMediaCols,
    commonMediaIndexes,
    commonMediaListCols,
    commonMediaListIndexes,
    createGenericTable,
    createMediaTagsTable,
} from "@/server/database/schema/media/_helper";


const createTvMediaSchema = <T extends TvMediaType>(mediaType: T) => {
    const media = snakeCase.table(mediaType, {
        backdropPath: text(),
        originalName: text(),
        lastAirDate: text(),
        homepage: text(),
        createdBy: text(),
        duration: integer().notNull(),
        totalSeasons: integer().notNull(),
        totalEpisodes: integer().notNull(),
        originCountry: text(),
        originalLanguage: text(),
        prodStatus: text(),
        voteAverage: real(),
        voteCount: real(),
        popularity: real(),
        seasonToAir: integer(),
        episodeToAir: integer(),
        nextEpisodeToAir: text(),
        apiId: integer().unique().notNull(),
        ...commonMediaCols(mediaType),
    }, (table) => [
        ...commonMediaIndexes(table, mediaType),
        index(`ix_${mediaType}_created_by`).on(table.createdBy).where(sql`${table.createdBy} IS NOT NULL`),
        index(`ix_${mediaType}_created_by_multi`).on(table.createdBy).where(sql`instr(${table.createdBy}, ',') > 0`),
    ]);

    const list = snakeCase.table(`${mediaType}_list`, {
        currentSeason: integer().notNull(),
        currentEpisode: integer().notNull(),
        redo: integer().default(0).notNull(),
        total: integer("total").default(0).notNull(),
        ...commonMediaListCols(media.id, mediaType),
    }, (table) => [
        ...commonMediaListIndexes(table, mediaType),
        check(`${mediaType}_list_redo_check`, sql`${table.redo} >= 0`),
    ]);

    const listSeasonsTableName = `${mediaType}_list_seasons` as const;
    const listSeasons = snakeCase.table(listSeasonsTableName, {
        rating: real(),
        season: integer().notNull(),
        redo: integer().default(0).notNull(),
        listId: integer().notNull().references(() => list.id, { onDelete: "cascade" }),
    }, (table) => [
        primaryKey({ columns: [table.listId, table.season] }),
        index(`ix_${listSeasonsTableName}_redo_high`).on(table.listId, table.redo).where(sql`${table.redo} >= 3`),
        check(`${listSeasonsTableName}_season_check`, sql`${table.season} >= 1`),
        check(`${listSeasonsTableName}_redo_check`, sql`${table.redo} >= 0 AND ${table.redo} <= ${sql.raw(String(REDO_MAX))}`),
        check(`${listSeasonsTableName}_rating_check`, sql`${table.rating} IS NULL OR (${table.rating} >= 0 AND ${table.rating} <= 10)`),
    ]);

    const epsTableName = `${mediaType}_episodes_per_season` as const;
    const episodesPerSeason = snakeCase.table(epsTableName, {
        id: integer().primaryKey().notNull(),
        mediaId: integer().notNull().references(() => media.id, { onDelete: "cascade" }),
        season: integer().notNull(),
        episodes: integer().notNull(),
    }, (table) => [uniqueIndex(`ux_${epsTableName}_media_season`).on(table.mediaId, table.season)]);

    return {
        media,
        list,
        listSeasons,
        episodesPerSeason,
        genre: createGenericTable(`${mediaType}_genre`, media.id),
        actors: createGenericTable(`${mediaType}_actors`, media.id),
        network: createGenericTable(`${mediaType}_network`, media.id),
        tags: createMediaTagsTable(mediaType, list.id),
    };
};


export const {
    media: series,
    list: seriesList,
    listSeasons: seriesListSeasons,
    genre: seriesGenre,
    actors: seriesActors,
    network: seriesNetwork,
    episodesPerSeason: seriesEpisodesPerSeason,
    tags: seriesTags,
} = createTvMediaSchema(MediaType.SERIES);


export const {
    media: anime,
    list: animeList,
    listSeasons: animeListSeasons,
    genre: animeGenre,
    actors: animeActors,
    network: animeNetwork,
    episodesPerSeason: animeEpisodesPerSeason,
    tags: animeTags,
} = createTvMediaSchema(MediaType.ANIME);
