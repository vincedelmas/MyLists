import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {ApiProviderType, MediaType} from "@/lib/utils/enums";
import {books, booksList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
    importCommentSchema,
    importExternalStringIdSchema,
    importFavoriteSchema,
    importIsbnSchema,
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


const optionalTextSchema = z.string().trim().nullable().optional().transform(value => (value === "" ? null : value));


export const booksFinalListInsertSchema = createInsertSchema(booksList).extend({
    status: mediaStatusSchema(MediaType.BOOKS),
    customCover: z.string().nullable().optional(),
});


const booksImportListSchema = createInsertSchema(booksList).extend({
    redo: importRedoSchema,
    total: importTotalSchema,
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    customPages: importTotalSchema,
    customTitle: optionalTextSchema,
    customLanguage: optionalTextSchema,
    customPublisher: optionalTextSchema,
    customReleaseDate: optionalTextSchema,
    actualPage: nullableImportProgressSchema,
    status: mediaStatusSchema(MediaType.BOOKS),
});


export const booksImportPayloadSchema = booksImportListSchema.omit({
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
}).extend({ isbn: importIsbnSchema });


export const booksImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.BOOKS),
    externalApiId: importExternalStringIdSchema,
    ...booksImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.BOOKS));
