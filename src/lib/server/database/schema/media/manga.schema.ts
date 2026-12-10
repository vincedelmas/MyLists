import {MediaType} from "@/lib/utils/enums";
import {integer, real, snakeCase, text} from "drizzle-orm/sqlite-core";
import {
    commonMediaCols,
    commonMediaIndexes,
    commonMediaListCols,
    commonMediaListIndexes,
    createGenericTable,
    createMediaTagsTable,
} from "@/lib/server/database/schema/media/_helper";


export const manga = snakeCase.table("manga", {
    originalName: text(),
    chapters: integer(),
    prodStatus: text(),
    siteUrl: text(),
    endDate: text(),
    volumes: integer(),
    voteAverage: real(),
    voteCount: real(),
    popularity: real(),
    publishers: text(),
    apiId: integer().unique().notNull(),
    ...commonMediaCols(MediaType.MANGA),
}, (table) => commonMediaIndexes(table, MediaType.MANGA));


export const mangaList = snakeCase.table("manga_list", {
    currentChapter: integer().notNull(),
    redo: integer().default(0).notNull(),
    total: integer("total").default(0).notNull(),
    ...commonMediaListCols(manga.id, MediaType.MANGA),
}, (table) => commonMediaListIndexes(table, MediaType.MANGA));


export const mangaGenre = createGenericTable("manga_genre", manga.id);
export const mangaAuthors = createGenericTable("manga_authors", manga.id);
export const mangaTags = createMediaTagsTable(MediaType.MANGA, mangaList.id);
