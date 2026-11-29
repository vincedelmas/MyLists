import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {createInsertSchema} from "drizzle-orm/zod";
import {movies, moviesList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {minimalMyListsCSVSchema} from "@/lib/server/domain/imports/mylists-format";
import {
    importCommentSchema,
    importExternalNumericIdSchema,
    importFavoriteSchema,
    importRatingSchema,
    importRedoSchema,
    importTotalSchema
} from "@/lib/server/domain/imports/import-list-validation";


export type Movie = typeof movies.$inferSelect;
export type MoviesList = typeof moviesList.$inferSelect;


export type UpsertMovieWithDetails = {
    mediaData: typeof movies.$inferInsert,
    actorsData?: { name: string }[],
    genresData?: { name: string }[],
};

export type UpdateMovieWithDetails = Omit<UpsertMovieWithDetails, "mediaData"> & {
    mediaData: Partial<UpsertMovieWithDetails["mediaData"]> & Pick<UpsertMovieWithDetails["mediaData"], "apiId">;
};


export const moviesFinalListInsertSchema = createInsertSchema(moviesList).extend({
    status: mediaStatusSchema(MediaType.MOVIES),
    customCover: z.string().nullable().optional(),
});


const moviesCSVListSchema = createInsertSchema(moviesList).extend({
    redo: importRedoSchema,
    total: importTotalSchema,
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    status: mediaStatusSchema(MediaType.MOVIES),
});


export const moviesImportPayloadSchema = moviesCSVListSchema.omit({
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
});


export const moviesMyListsCSVRowSchema = minimalMyListsCSVSchema.extend({
    ...moviesImportPayloadSchema.shape,
    externalApiId: importExternalNumericIdSchema,
});
