import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {createInsertSchema} from "drizzle-orm/zod";
import {books, booksList} from "@/lib/server/database/schema";
import {emptyStringToNull} from "@/lib/utils/formatting/text";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {minimalMyListsCSVSchema} from "@/lib/server/domain/imports/mylists-format";
import {
    importCommentSchema,
    importFavoriteSchema,
    importRatingSchema,
    importRedoSchema,
    importTotalSchema,
    nullableImportProgressSchema
} from "@/lib/server/domain/imports/import-list-validation";


export type Book = typeof books.$inferSelect;
export type BooksList = typeof booksList.$inferSelect;


export type InsertBooksWithDetails = {
    mediaData: typeof books.$inferInsert,
    genresData: { name: string }[],
    authorsData: { name: string }[],
};


export type UpsertBooksWithDetails = {
    mediaData: typeof books.$inferInsert;
    genresData?: { name: string }[],
    authorsData?: { name: string }[],
};


export type UpdateBooksWithDetails = {
    mediaData: Partial<typeof books.$inferInsert> & { apiId: string };
    genresData?: { name: string }[],
    authorsData?: { name: string }[],
};


const optionalCsvTextSchema = z.preprocess(emptyStringToNull, z.string().trim().nullish());


export const booksFinalListInsertSchema = createInsertSchema(booksList).extend({
    status: mediaStatusSchema(MediaType.BOOKS),
    customCover: z.string().nullable().optional(),
});


const booksCSVListSchema = createInsertSchema(booksList).extend({
    redo: importRedoSchema,
    total: importTotalSchema,
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    customPages: importTotalSchema,
    customTitle: optionalCsvTextSchema,
    customLanguage: optionalCsvTextSchema,
    customPublisher: optionalCsvTextSchema,
    customReleaseDate: optionalCsvTextSchema,
    actualPage: nullableImportProgressSchema,
    status: mediaStatusSchema(MediaType.BOOKS),
});


export const booksImportPayloadSchema = booksCSVListSchema.omit({
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
});


export const booksMyListsCSVRowSchema = minimalMyListsCSVSchema.extend(booksImportPayloadSchema.shape);
