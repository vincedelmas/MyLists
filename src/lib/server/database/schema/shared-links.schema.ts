import {sql} from "drizzle-orm";
import {MediaType} from "@/lib/utils/enums";
import {user} from "@/lib/server/database/schema/auth.schema";
import {collections} from "@/lib/server/database/schema/collections.schema";
import type {SharedLinkTargetKind} from "@/lib/schemas/shared-links.schema";
import {dynamicLists} from "@/lib/server/database/schema/dynamic-lists.schema";
import {check, index, integer, snakeCase, text, uniqueIndex} from "drizzle-orm/sqlite-core";


export const sharedLinks = snakeCase.table("shared_links", {
    id: integer("id").primaryKey({ autoIncrement: true }).notNull(),
    userId: integer("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    mediaType: text("media_type").$type<MediaType>(),
    targetKind: text("target_kind").$type<SharedLinkTargetKind>().notNull(),
    createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`).notNull(),
    collectionId: integer("collection_id").references(() => collections.id, { onDelete: "cascade" }),
    dynamicListId: integer("dynamic_list_id").references(() => dynamicLists.id, { onDelete: "cascade" }),
}, (table) => [
    index("ix_shared_links_user_id").on(table.userId),
    uniqueIndex("ux_shared_links_token").on(table.token),
    uniqueIndex("ux_shared_links_collection").on(table.collectionId).where(sql`${table.targetKind} = 'collection'`),
    uniqueIndex("ux_shared_links_dynamic_list").on(table.dynamicListId).where(sql`${table.targetKind} = 'dynamic'`),
    uniqueIndex("ux_shared_links_user_media_type").on(table.userId, table.mediaType).where(sql`${table.targetKind} = 'tracking'`),
    check("shared_links_target_check", sql`
        (${table.targetKind} = 'tracking' AND ${table.mediaType} IS NOT NULL AND ${table.dynamicListId} IS NULL AND ${table.collectionId} IS NULL)
        OR (${table.targetKind} = 'dynamic' AND ${table.mediaType} IS NULL AND ${table.dynamicListId} IS NOT NULL AND ${table.collectionId} IS NULL)
        OR (${table.targetKind} = 'collection' AND ${table.mediaType} IS NULL AND ${table.dynamicListId} IS NULL AND ${table.collectionId} IS NOT NULL)
    `),
]);
