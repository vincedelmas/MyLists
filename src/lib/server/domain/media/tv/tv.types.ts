import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {series, seriesList} from "@/lib/server/database/schema";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {ApiProviderType, MediaType, TvMediaType} from "@/lib/utils/enums";
import {type TvSeasonState, tvSeasonStatesSchema} from "@/lib/schemas/tv-seasons.schema";
import type {EpsPerSeasonType, NameObj, UpdateMediaWithDetails} from "@/lib/types/media-common.types";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
    COMMON_IMPORT_OMIT,
    importCommentSchema,
    importExternalNumericIdSchema,
    importFavoriteSchema,
    importImdbIdSchema,
    importProgressSchema,
    importRatingSchema
} from "@/lib/server/domain/imports/import-list-validation";


export type TvType = typeof series.$inferSelect;
export type TvList = typeof seriesList.$inferSelect;
export type TvListUpdate = TvList & { seasonChanges?: (Pick<TvSeasonState, "season"> & Partial<Pick<TvSeasonState, "rating" | "redo">>)[] };


export type UpsertTvWithDetails = {
    mediaData: typeof series.$inferInsert;
    actorsData?: NameObj[];
    networkData?: NameObj[];
    genresData?: NameObj[] | null;
    seasonsData?: EpsPerSeasonType[];
};

export type UpdateTvWithDetails = UpdateMediaWithDetails<UpsertTvWithDetails>;


const tvImportListSchema = createInsertSchema(seriesList).extend({
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    status: mediaStatusSchema(MediaType.SERIES),
    firstWatchProgress: importProgressSchema,
    seasons: tvSeasonStatesSchema.nullish().transform(value => value ?? undefined),
});


export const tvImportPayloadSchema = tvImportListSchema.omit({
    ...COMMON_IMPORT_OMIT,
    redo: true,
    total: true,
    currentSeason: true,
    currentEpisode: true,
}).extend({
    imdbId: importImdbIdSchema,
});


export const tvFinalListInsertSchema = createInsertSchema(seriesList).extend({
    status: mediaStatusSchema(MediaType.SERIES),
    customCover: z.string().nullable().optional(),
    redo: z.number().int().min(0),
    seasons: tvSeasonStatesSchema,
});


const createTvImportItemSchema = <T extends TvMediaType | "tv">(mediaType: T) =>
    myListsImportBaseItemSchema.extend({
        mediaType: z.literal(mediaType),
        externalApiId: importExternalNumericIdSchema,
        ...tvImportPayloadSchema.shape,
        status: mediaStatusSchema(mediaType === MediaType.ANIME ? MediaType.ANIME : MediaType.SERIES),
    }).superRefine(refineImportIdentity(ApiProviderType.TMDB));


export const seriesImportItemSchema = createTvImportItemSchema(MediaType.SERIES);
export const animeImportItemSchema = createTvImportItemSchema(MediaType.ANIME);
export const autoTvImportItemSchema = createTvImportItemSchema("tv");
