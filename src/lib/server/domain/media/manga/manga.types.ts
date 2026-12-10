import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {ApiProviderType, MediaType} from "@/lib/utils/enums";
import {manga, mangaList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import type {NameObj, UpdateMediaWithDetails} from "@/lib/types/media-common.types";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
    COMMON_IMPORT_OMIT,
    importCommentSchema,
    importExternalNumericIdSchema,
    importFavoriteSchema,
    importProgressSchema,
    importRatingSchema,
    importRedoSchema,
    importTotalSchema
} from "@/lib/server/domain/imports/import-list-validation";


export type Manga = typeof manga.$inferSelect;
export type MangaList = typeof mangaList.$inferSelect;


export type UpsertMangaWithDetails = {
    mediaData: typeof manga.$inferInsert;
    genresData?: NameObj[];
    authorsData?: NameObj[];
};

export type UpdateMangaWithDetails = UpdateMediaWithDetails<UpsertMangaWithDetails>;


export const mangaFinalListInsertSchema = createInsertSchema(mangaList).extend({
    status: mediaStatusSchema(MediaType.MANGA),
    customCover: z.string().nullable().optional(),
});


const mangaImportListSchema = createInsertSchema(mangaList).extend({
    redo: importRedoSchema,
    total: importTotalSchema,
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    currentChapter: importProgressSchema,
    status: mediaStatusSchema(MediaType.MANGA),
});


export const mangaImportPayloadSchema = mangaImportListSchema.omit(COMMON_IMPORT_OMIT);


export const mangaImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.MANGA),
    externalApiId: importExternalNumericIdSchema,
    ...mangaImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.MANGA));
