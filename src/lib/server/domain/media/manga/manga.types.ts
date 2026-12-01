import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {ApiProviderType, MediaType} from "@/lib/utils/enums";
import {manga, mangaList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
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
    mediaData: typeof manga.$inferInsert,
    genresData?: { name: string }[],
    authorsData?: { name: string }[],
};

export type UpdateMangaWithDetails = Omit<UpsertMangaWithDetails, "mediaData"> & {
    mediaData: Partial<UpsertMangaWithDetails["mediaData"]> & Pick<UpsertMangaWithDetails["mediaData"], "apiId">;
};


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


export const mangaImportPayloadSchema = mangaImportListSchema.omit({
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
});


export const mangaImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.MANGA),
    externalApiId: importExternalNumericIdSchema,
    ...mangaImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.MANGA));
