import * as z from "zod";
import {ApiProviderType, GamesPlatformsEnum, MediaType, type TvMediaType} from "@/shared/utils/enums";
import {myListsImportBaseItemSchema, refineImportIdentity} from "@/server/domain/imports/mylists-format";
import {mediaStatusSchema} from "@/shared/schemas/user-media.schema";
import {refineGameAchievementsPair} from "@/shared/media-definitions/base/media-updates";
import {
    COMMENT_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    REDO_MAX,
} from "@/shared/utils/constants";


const nullishInt = (max: number) => z.number().int().min(0).max(max).nullish().transform(v => v ?? undefined);
const nullableProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).nullish();
const optionalTextSchema = z.string().trim().nullish().transform(v => (v === "" ? null : v));

const positiveNumericStringId = (error: string, requireSafeInt = false) => z.union([z.string(), z.number().int().positive()])
    .transform(v => String(v).trim())
    .pipe(z.string().min(1, error).refine(v => /^[1-9]\d*$/.test(v) && (!requireSafeInt || Number.isSafeInteger(Number(v))), error))
    .nullish();

const externalNumericIdSchema = positiveNumericStringId("External media ID must be a positive whole number", true).transform(v => v ?? null);
const imdbIdSchema = z.string().trim().regex(/^tt\d+$/, "IMDb ID must start with tt followed by digits").nullish().transform(v => v ?? undefined);

const tvSeasonStatesSchema = z.array(z.object({
    redo: z.number().int().min(0).max(REDO_MAX),
    season: z.number().int().min(1).max(PROGRESS_MAX),
    rating: z.number().min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX).nullable(),
})).max(PROGRESS_MAX).refine(rows => new Set(rows.map(r => r.season)).size === rows.length, "Duplicate season numbers.");

const importCommonListFields = {
    favorite: z.boolean().nullish().transform(v => v ?? undefined),
    rating: z.number().min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX).nullish(),
    comment: z.string()
        .max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters`).nullish()
        .transform(v => (v === undefined ? undefined : v || null)),
};


const buildImportItemSchema = <
    TMediaType extends MediaType | "tv",
    TExternalId extends z.ZodType<string | null>,
    TPayloadShape extends z.ZodRawShape,
>(
    mediaType: TMediaType,
    provider: ApiProviderType,
    externalApiId: TExternalId,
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
    TMediaType extends MediaType,
    TListFields extends z.ZodRawShape,
    TPayloadExtra extends z.ZodRawShape = Record<never, never>,
>(config: {
    mediaType: TMediaType;
    provider: ApiProviderType;
    listFields: TListFields;
    payloadExtra?: TPayloadExtra;
    externalApiId?: z.ZodType<string | null>;
}) => {
    const payload = z.object({
        ...importCommonListFields,
        ...config.listFields,
        status: mediaStatusSchema(config.mediaType),
        ...(config.payloadExtra ?? {} as TPayloadExtra),
    });
    const item = buildImportItemSchema(
        config.mediaType,
        config.provider,
        config.externalApiId ?? externalNumericIdSchema,
        payload.shape,
    );
    return { payload, item };
};


const booksImport = createMediaImportSet({
    mediaType: MediaType.BOOKS,
    provider: ApiProviderType.BOOKS,
    externalApiId: z.string().trim().min(1, "External media ID is required").nullish().transform(v => v ?? null),
    payloadExtra: {
        isbn: z.string().trim().transform(v => v.replace(/[\s-]/g, ""))
            .pipe(z.string().regex(/^(?:\d{9}[\dXx]|\d{13})$/, "ISBN must be 10 or 13 characters"))
            .nullish().transform(v => v ?? undefined),
    },
    listFields: {
        redo: nullishInt(REDO_MAX),
        total: nullishInt(PROGRESS_MAX),
        customPages: nullishInt(PROGRESS_MAX),
        customTitle: optionalTextSchema,
        customLanguage: optionalTextSchema,
        customPublisher: optionalTextSchema,
        customReleaseDate: optionalTextSchema,
        actualPage: nullableProgressSchema,
    },
});
export const { payload: booksImportPayloadSchema, item: booksImportItemSchema } = booksImport;


const gamesImport = createMediaImportSet({
    mediaType: MediaType.GAMES,
    provider: ApiProviderType.IGDB,
    payloadExtra: {
        steamAppId: positiveNumericStringId("Steam App ID must be a positive whole number").transform(v => v ?? undefined),
    },
    listFields: {
        playtime: nullishInt(PLAYTIME_MAX_MINUTES),
        achievementsTotal: nullableProgressSchema,
        achievementsUnlocked: nullableProgressSchema,
        platform: z.enum(GamesPlatformsEnum).nullish(),
    },
});
export const gamesImportPayloadSchema = gamesImport.payload.superRefine(refineGameAchievementsPair);
export const gamesImportItemSchema = gamesImport.item.superRefine(refineGameAchievementsPair);


const mangaImport = createMediaImportSet({
    mediaType: MediaType.MANGA,
    provider: ApiProviderType.MANGA,
    listFields: { redo: nullishInt(REDO_MAX), total: nullishInt(PROGRESS_MAX), currentChapter: nullishInt(PROGRESS_MAX) },
});
export const { payload: mangaImportPayloadSchema, item: mangaImportItemSchema } = mangaImport;


const moviesImport = createMediaImportSet({
    mediaType: MediaType.MOVIES,
    provider: ApiProviderType.TMDB,
    payloadExtra: { imdbId: imdbIdSchema },
    listFields: { redo: nullishInt(REDO_MAX), total: nullishInt(PROGRESS_MAX) },
});
export const { payload: moviesImportPayloadSchema, item: moviesImportItemSchema } = moviesImport;


const tvPayloadBase = z.object({
    ...importCommonListFields,
    firstWatchProgress: nullishInt(PROGRESS_MAX),
    seasons: tvSeasonStatesSchema.nullish().transform(v => v ?? undefined),
    imdbId: imdbIdSchema,
});

export const tvImportPayloadSchemas = {
    [MediaType.SERIES]: tvPayloadBase.extend({ status: mediaStatusSchema(MediaType.SERIES) }),
    [MediaType.ANIME]: tvPayloadBase.extend({ status: mediaStatusSchema(MediaType.ANIME) }),
};

const createTvImportItemSchema = <T extends TvMediaType | "tv">(mediaType: T) =>
    buildImportItemSchema(mediaType, ApiProviderType.TMDB, externalNumericIdSchema, {
        ...tvPayloadBase.shape,
        status: mediaStatusSchema(mediaType === MediaType.ANIME ? MediaType.ANIME : MediaType.SERIES),
    });

export const seriesImportItemSchema = createTvImportItemSchema(MediaType.SERIES);
export const animeImportItemSchema = createTvImportItemSchema(MediaType.ANIME);
export const autoTvImportItemSchema = createTvImportItemSchema("tv");
