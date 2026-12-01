import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {ApiProviderType, MediaType, TvMediaType} from "@/lib/utils/enums";
import {mediaStatusSchema} from "@/lib/schemas/media-status.schema";
import {anime, animeList, series, seriesList} from "@/lib/server/database/schema";
import {type TvSeasonState, tvSeasonStatesSchema} from "@/lib/schemas/tv-seasons.schema";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {
    importCommentSchema,
    importExternalNumericIdSchema,
    importFavoriteSchema,
    importImdbIdSchema,
    importProgressSchema,
    importRatingSchema
} from "@/lib/server/domain/imports/import-list-validation";


type Series = typeof series.$inferSelect;
type Anime = typeof anime.$inferSelect;

type SeriesList = typeof seriesList.$inferSelect;
type AnimeList = typeof animeList.$inferSelect;

export type TvType = Series | Anime;
export type TvList = SeriesList | AnimeList;
export type TvListUpdate = TvList & { seasonChanges?: (Pick<TvSeasonState, "season"> & Partial<Pick<TvSeasonState, "rating" | "redo">>)[] };


export type UpsertTvWithDetails = {
    mediaData: typeof series.$inferInsert | typeof anime.$inferInsert,
    actorsData?: { name: string }[],
    networkData?: { name: string }[],
    genresData?: { name: string }[] | null,
    seasonsData?: { season: number, episodes: number }[],
};


export type UpdateTvWithDetails = Omit<UpsertTvWithDetails, "mediaData"> & {
    mediaData: Partial<UpsertTvWithDetails["mediaData"]> & Pick<UpsertTvWithDetails["mediaData"], "apiId">;
};


const tvListSchemaOverrides = (mediaType: TvMediaType) => ({
    rating: importRatingSchema,
    comment: importCommentSchema,
    favorite: importFavoriteSchema,
    status: mediaStatusSchema(mediaType),
    firstWatchProgress: importProgressSchema,
    seasons: tvSeasonStatesSchema.nullish().transform(value => value ?? undefined),
});


const seriesImportListSchema = createInsertSchema(seriesList).extend(tvListSchemaOverrides(MediaType.SERIES));
const animeImportListSchema = createInsertSchema(animeList).extend(tvListSchemaOverrides(MediaType.ANIME));


const seriesFinalListInsertSchema = createInsertSchema(seriesList).extend({
    status: mediaStatusSchema(MediaType.SERIES),
    customCover: z.string().nullable().optional(),
    redo: z.number().int().min(0),
    seasons: tvSeasonStatesSchema,
});


const animeFinalListInsertSchema = createInsertSchema(animeList).extend({
    status: mediaStatusSchema(MediaType.ANIME),
    customCover: z.string().nullable().optional(),
    redo: z.number().int().min(0),
    seasons: tvSeasonStatesSchema,
});


const seriesImportPayloadSchema = seriesImportListSchema.omit({
    id: true,
    redo: true,
    total: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    currentSeason: true,
    currentEpisode: true,
    releaseNotificationsEnabled: true,
}).extend({
    imdbId: importImdbIdSchema,
});


const animeImportPayloadSchema = animeImportListSchema.omit({
    id: true,
    redo: true,
    total: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    currentSeason: true,
    currentEpisode: true,
    releaseNotificationsEnabled: true,
}).extend({
    imdbId: importImdbIdSchema,
});


export const tvImportPayloadSchema = z.union([seriesImportPayloadSchema, animeImportPayloadSchema]);


export const tvFinalListInsertSchema = z.union([seriesFinalListInsertSchema, animeFinalListInsertSchema]);


export const seriesImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.SERIES),
    externalApiId: importExternalNumericIdSchema,
    ...seriesImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.TMDB));


export const animeImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal(MediaType.ANIME),
    externalApiId: importExternalNumericIdSchema,
    ...animeImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.TMDB));


export const autoTvImportItemSchema = myListsImportBaseItemSchema.extend({
    mediaType: z.literal("tv"),
    externalApiId: importExternalNumericIdSchema,
    ...seriesImportPayloadSchema.shape,
}).superRefine(refineImportIdentity(ApiProviderType.TMDB));
