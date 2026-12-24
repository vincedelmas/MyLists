import {sql} from "drizzle-orm";
import {user} from "./auth.schema";
import {MediaType} from "@/shared/utils/enums";
import {check, index, integer, snakeCase, text, uniqueIndex} from "drizzle-orm/sqlite-core";


export const userMediaOfYear = snakeCase.table("user_media_of_year", {
    id: integer().primaryKey().notNull(),
    userId: integer().notNull().references(() => user.id, { onDelete: "cascade" }),
    blurb: text(),
    year: integer().notNull(),
    mediaId: integer().notNull(),
    position: integer().notNull(),
    mediaType: text().$type<MediaType>().notNull(),
    createdAt: text().default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    updatedAt: text().default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    isOverall: integer({ mode: "boolean" }).default(false).notNull(),
}, (table) => [
    check("user_media_of_year_year_check", sql`${table.year} >= 1900`),
    index("ix_user_media_of_year_user_year_pos").on(table.userId, table.year, table.position),
    index("ix_user_media_of_year_user_media").on(table.userId, table.mediaType, table.mediaId),
    check("user_media_of_year_position_check", sql`${table.position} >= 0 AND ${table.position} < 6`),
    uniqueIndex("ux_user_media_of_year_item").on(table.userId, table.year, table.mediaType, table.mediaId),
    uniqueIndex("ux_user_media_of_year_overall").on(table.userId, table.year).where(sql`${table.isOverall} = 1`),
]);
