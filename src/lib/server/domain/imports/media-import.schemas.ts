import * as z from "zod";
import {createInsertSchema} from "drizzle-orm/zod";
import {booksList, gamesList, mangaList, moviesList, seriesList} from "@/lib/server/database/schema";
import {ApiProviderType, GamesPlatformsEnum, MediaType, type TvMediaType} from "@/lib/utils/enums";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/lib/server/domain/imports/mylists-format";
import {mediaStatusSchema, refineGameAchievementsPair, tvSeasonStatesSchema} from "@/lib/schemas/user-media.schema";
import {
    COMMON_IMPORT_OMIT,
    importCommonListFields,
    importExternalNumericIdSchema,
    importExternalStringIdSchema,
    importImdbIdSchema,
    importIsbnSchema,
    importPlaytimeSchema,
    importProgressSchema,
    importRedoSchema,
    importSteamAppIdSchema,
    nullableImportProgressSchema,
    optionalImportTextSchema,
} from "@/lib/server/domain/imports/import-list-validation";


const createImportItemSchema = <
    TMediaType extends MediaType | "tv",
    TPayloadShape extends z.ZodRawShape,
>(
    mediaType: TMediaType,
    provider: ApiProviderType,
    externalApiId: typeof importExternalNumericIdSchema | typeof importExternalStringIdSchema,
    payloadShape: TPayloadShape,
) => {
    const refineIdentity = refineImportIdentity(provider);
    return myListsImportBaseItemSchema.extend({
        mediaType: z.literal(mediaType),
        externalApiId,
        ...payloadShape,
    }).superRefine((data, ctx) => refineIdentity(data as Parameters<typeof refineIdentity>[0], ctx));
};

const createMediaImportSet = <
    TBaseShape extends z.ZodRawShape,
    TMediaType extends MediaType,
    TListFields extends z.ZodRawShape,
    TPayloadExtra extends z.ZodRawShape = Record<never, never>,
    TFinalExtra extends z.ZodRawShape = Record<never, never>,
>(config: {
    base: z.ZodObject<TBaseShape>;
    mediaType: TMediaType;
    provider: ApiProviderType;
    listFields: TListFields;
    finalExtra?: TFinalExtra;
    payloadExtra?: TPayloadExtra;
    externalApiId?: typeof importExternalNumericIdSchema | typeof importExternalStringIdSchema;
}) => {
    const status = mediaStatusSchema(config.mediaType);
    const finalInsert = config.base.extend({
        status,
        customCover: z.string().nullable().optional(),
        ...config.finalExtra,
    } as { status: typeof status; customCover: z.ZodOptional<z.ZodNullable<z.ZodString>> } & TFinalExtra);
    const payload = config.base.extend({ ...importCommonListFields, ...config.listFields, status })
        .omit(COMMON_IMPORT_OMIT)
        .extend((config.payloadExtra ?? {}) as TPayloadExtra) as unknown as z.ZodObject<
            Omit<TBaseShape, keyof typeof COMMON_IMPORT_OMIT | keyof typeof importCommonListFields | keyof TListFields | "status">
            & typeof importCommonListFields
            & TListFields
            & { status: typeof status }
            & TPayloadExtra
        >;
    const item = createImportItemSchema(
        config.mediaType,
        config.provider,
        config.externalApiId ?? importExternalNumericIdSchema,
        payload.shape,
    );
    return { finalInsert, payload, item };
};


const booksImport = createMediaImportSet({
    base: createInsertSchema(booksList),
    mediaType: MediaType.BOOKS,
    provider: ApiProviderType.BOOKS,
    externalApiId: importExternalStringIdSchema,
    payloadExtra: { isbn: importIsbnSchema },
    listFields: {
        redo: importRedoSchema,
        total: importProgressSchema,
        customPages: importProgressSchema,
        customTitle: optionalImportTextSchema,
        customLanguage: optionalImportTextSchema,
        customPublisher: optionalImportTextSchema,
        customReleaseDate: optionalImportTextSchema,
        actualPage: nullableImportProgressSchema,
    },
});
export const { finalInsert: booksFinalListInsertSchema, payload: booksImportPayloadSchema, item: booksImportItemSchema } = booksImport;


const gamesImport = createMediaImportSet({
    base: createInsertSchema(gamesList),
    mediaType: MediaType.GAMES,
    provider: ApiProviderType.IGDB,
    payloadExtra: { steamAppId: importSteamAppIdSchema },
    finalExtra: { platform: z.enum(GamesPlatformsEnum).nullable().optional() },
    listFields: {
        playtime: importPlaytimeSchema,
        achievementsTotal: nullableImportProgressSchema,
        achievementsUnlocked: nullableImportProgressSchema,
        platform: z.enum(GamesPlatformsEnum).nullish(),
    },
});
export const gamesFinalListInsertSchema = gamesImport.finalInsert;
export const gamesImportPayloadSchema = gamesImport.payload.superRefine(refineGameAchievementsPair);
export const gamesImportItemSchema = gamesImport.item.superRefine(refineGameAchievementsPair);


const mangaImport = createMediaImportSet({
    base: createInsertSchema(mangaList),
    mediaType: MediaType.MANGA,
    provider: ApiProviderType.MANGA,
    listFields: { redo: importRedoSchema, total: importProgressSchema, currentChapter: importProgressSchema },
});
export const { finalInsert: mangaFinalListInsertSchema, payload: mangaImportPayloadSchema, item: mangaImportItemSchema } = mangaImport;


const moviesImport = createMediaImportSet({
    base: createInsertSchema(moviesList),
    mediaType: MediaType.MOVIES,
    provider: ApiProviderType.TMDB,
    payloadExtra: { imdbId: importImdbIdSchema },
    listFields: { redo: importRedoSchema, total: importProgressSchema },
});
export const { finalInsert: moviesFinalListInsertSchema, payload: moviesImportPayloadSchema, item: moviesImportItemSchema } = moviesImport;


const tvBase = createInsertSchema(seriesList);
const tvImportPayloadBaseSchema = tvBase.extend({
    ...importCommonListFields,
    firstWatchProgress: importProgressSchema,
    seasons: tvSeasonStatesSchema.nullish().transform(v => v ?? undefined),
}).omit({ ...COMMON_IMPORT_OMIT, redo: true, total: true, status: true, currentSeason: true, currentEpisode: true })
    .extend({ imdbId: importImdbIdSchema });

const tvFinalBase = tvBase.extend({
    customCover: z.string().nullable().optional(),
    redo: z.number().int().min(0),
    seasons: tvSeasonStatesSchema,
});

export const tvImportPayloadSchemas = {
    [MediaType.SERIES]: tvImportPayloadBaseSchema.extend({ status: mediaStatusSchema(MediaType.SERIES) }),
    [MediaType.ANIME]: tvImportPayloadBaseSchema.extend({ status: mediaStatusSchema(MediaType.ANIME) }),
};
export const tvFinalListInsertSchemas = {
    [MediaType.SERIES]: tvFinalBase.extend({ status: mediaStatusSchema(MediaType.SERIES) }),
    [MediaType.ANIME]: tvFinalBase.extend({ status: mediaStatusSchema(MediaType.ANIME) }),
};

const createTvImportItemSchema = <T extends TvMediaType | "tv">(mediaType: T) =>
    createImportItemSchema(mediaType, ApiProviderType.TMDB, importExternalNumericIdSchema, {
        ...tvImportPayloadBaseSchema.shape,
        status: mediaStatusSchema(mediaType === MediaType.ANIME ? MediaType.ANIME : MediaType.SERIES),
    });

export const seriesImportItemSchema = createTvImportItemSchema(MediaType.SERIES);
export const animeImportItemSchema = createTvImportItemSchema(MediaType.ANIME);
export const autoTvImportItemSchema = createTvImportItemSchema("tv");
