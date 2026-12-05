import {sql} from "drizzle-orm";
import {REDO_MAX} from "@/lib/utils/constants";
import {MediaType, Status} from "@/lib/utils/enums";
import {user} from "@/lib/server/database/schema/auth.schema";
import {mediaTags} from "@/lib/server/database/schema/media-tags.schema";
import {imageUrl, nullableImageUrl} from "@/lib/server/database/custom-types";
import {check, index, integer, primaryKey, real, SQLiteColumn, text, uniqueIndex} from "drizzle-orm/sqlite-core";


export const commonMediaCols = (mediaTypeName: MediaType) => {
    return {
        id: integer("id").primaryKey().notNull(),
        name: text("name").notNull(),
        releaseDate: text("release_date"),
        synopsis: text("synopsis"),
        imageCover: imageUrl("image_cover", `${mediaTypeName}-covers`).notNull(),
        lockStatus: integer({ mode: "boolean" }).default(false).notNull(),
        addedAt: text("added_at").default(sql`(CURRENT_TIMESTAMP)`),
        lastApiUpdate: text("last_api_update"),
    };
};


export const commonMediaIndexes = (table: { name: SQLiteColumn; imageCover: SQLiteColumn }, mediaTypeName: MediaType) => [
    index(`ix_${mediaTypeName}_missing_cover`).on(table.name).where(sql`${table.imageCover} = 'default.jpg'`),
];


export const commonMediaListCols = (modelMediaId: SQLiteColumn, mediaTypeName: MediaType) => {
    return {
        id: integer("id").primaryKey().notNull(),
        userId: integer("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
        mediaId: integer("media_id").notNull().references(() => modelMediaId),
        status: text("status").$type<Status>().notNull(),
        releaseNotificationsEnabled: integer("release_notifications_enabled", { mode: "boolean" }).default(true).notNull(),
        favorite: integer("favorite", { mode: "boolean" }).default(false).notNull(),
        comment: text("comment"),
        rating: real("rating"),
        customCover: nullableImageUrl("custom_cover", `${mediaTypeName}-covers`),
        addedAt: text("added_at").default(sql`(CURRENT_TIMESTAMP)`),
        lastUpdated: text("last_updated"),
    };
};


export const commonMediaListIndexes = (table: {
    userId: SQLiteColumn;
    mediaId: SQLiteColumn;
    status: SQLiteColumn;
    rating: SQLiteColumn;
    favorite: SQLiteColumn;
    addedAt: SQLiteColumn;
    lastUpdated: SQLiteColumn;
}, mediaTypeName: MediaType) => {
    return [
        uniqueIndex(`ux_${mediaTypeName}_list_user_media`).on(table.userId, table.mediaId),
        index(`ix_${mediaTypeName}_list_media_stats`).on(table.mediaId, table.status, table.userId, table.rating, table.favorite),
        index(`ix_${mediaTypeName}_list_user_status`).on(table.userId, table.status, table.mediaId),
        index(`ix_${mediaTypeName}_list_added_at`).on(table.addedAt),
        index(`ix_${mediaTypeName}_list_last_updated`).on(table.lastUpdated, table.mediaId),
        index(`ix_${mediaTypeName}_list_user_media_rating`).on(table.userId, table.mediaId, table.rating).where(sql`${table.rating} IS NOT NULL`),
        index(`ix_${mediaTypeName}_list_media_user_rating`).on(table.mediaId, table.userId, table.rating).where(sql`${table.rating} IS NOT NULL`),
        check(`${mediaTypeName}_list_rating_check`, sql`${table.rating} IS NULL OR (${table.rating} >= 0 AND ${table.rating} <= 10)`),
        check(`${mediaTypeName}_list_favorite_check`, sql`${table.favorite} IN (0, 1)`),
    ];
};


export const commonGenericCols = (modelMediaId: SQLiteColumn) => {
    return {
        id: integer().primaryKey().notNull(),
        mediaId: integer().notNull().references(() => modelMediaId, { onDelete: "cascade" }),
        name: text("name").notNull(),
    };
};


export const commonGenericIndexes = (table: { mediaId: SQLiteColumn; name: SQLiteColumn }, tableName: string) => {
    return [
        uniqueIndex(`ux_${tableName}_media_name`).on(table.mediaId, table.name),
        index(`ix_${tableName}_name_media`).on(table.name, table.mediaId),
    ];
};


export const commonMediaTagsCols = (listId: SQLiteColumn) => {
    return {
        listId: integer().notNull().references(() => listId, { onDelete: "cascade" }),
        tagId: integer().notNull().references(() => mediaTags.id, { onDelete: "cascade" }),
    };
};


export const commonMediaTagsIndexes = (table: { listId: SQLiteColumn; tagId: SQLiteColumn }, mediaTypeName: MediaType) => {
    return [
        primaryKey({ columns: [table.listId, table.tagId] }),
        index(`ix_${mediaTypeName}_tags_tag_list`).on(table.tagId, table.listId),
    ];
};


export const commMediaEpsCols = (modelMediaId: SQLiteColumn) => {
    return {
        id: integer().primaryKey().notNull(),
        mediaId: integer().notNull().references(() => modelMediaId, { onDelete: "cascade" }),
        season: integer().notNull(),
        episodes: integer().notNull(),
    };
};


export const commonMediaEpsIndexes = (table: { mediaId: SQLiteColumn; season: SQLiteColumn }, tableName: string) => {
    return [uniqueIndex(`ux_${tableName}_media_season`).on(table.mediaId, table.season)];
};


export const commonTvSeasonCols = (listId: SQLiteColumn) => ({
    rating: real(),
    season: integer().notNull(),
    redo: integer().default(0).notNull(),
    listId: integer().notNull().references(() => listId, { onDelete: "cascade" }),
});


export const commonTvSeasonIndexes = (table: { listId: SQLiteColumn; season: SQLiteColumn; redo: SQLiteColumn; rating: SQLiteColumn }, tableName: string) => [
    primaryKey({ columns: [table.listId, table.season] }),
    index(`ix_${tableName}_redo_high`).on(table.listId, table.redo).where(sql`${table.redo} >= 3`),
    check(`${tableName}_season_check`, sql`${table.season} >= 1`),
    check(`${tableName}_redo_check`, sql`${table.redo} >= 0 AND ${table.redo} <= ${sql.raw(String(REDO_MAX))}`),
    check(`${tableName}_rating_check`, sql`${table.rating} IS NULL OR (${table.rating} >= 0 AND ${table.rating} <= 10)`),
];
