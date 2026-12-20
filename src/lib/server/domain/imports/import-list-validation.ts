import * as z from "zod";
import {
    COMMENT_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    REDO_MAX,
} from "@/lib/utils/constants";


export const COMMON_IMPORT_OMIT = {
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
} as const;

const nullishInt = (max: number) => z.number().int().min(0).max(max).nullish().transform(v => v ?? undefined);

const positiveNumericStringId = (error: string, requireSafeInt = false) => z.union([z.string(), z.number().int().positive()])
    .transform(v => String(v).trim())
    .pipe(z.string().min(1, error).refine(v => /^[1-9]\d*$/.test(v) && (!requireSafeInt || Number.isSafeInteger(Number(v))), error))
    .nullish();

export const optionalImportTextSchema = z.string().trim().nullish().transform(v => (v === "" ? null : v));
export const nullableImportProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).nullish();
export const importProgressSchema = nullableImportProgressSchema.transform(v => v ?? undefined);
export const importRedoSchema = nullishInt(REDO_MAX);
export const importPlaytimeSchema = nullishInt(PLAYTIME_MAX_MINUTES);

export const importCommonListFields = {
    favorite: z.boolean().nullish(),
    rating: z.number().min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX).nullish(),
    comment: z.string()
        .max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters`).nullish()
        .transform(v => (v === undefined ? undefined : v || null)),
};

export const importExternalNumericIdSchema = positiveNumericStringId("External media ID must be a positive whole number", true)
    .transform(v => v ?? null);
export const importExternalStringIdSchema = z.string().trim().min(1, "External media ID is required").nullish().transform(v => v ?? null);
export const importImdbIdSchema = z.string().trim().regex(/^tt\d+$/, "IMDb ID must start with tt followed by digits").nullish().transform(v => v ?? undefined);
export const importIsbnSchema = z.string().trim().transform(v => v.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^(?:\d{9}[\dXx]|\d{13})$/, "ISBN must be 10 or 13 characters")).nullish().transform(v => v ?? undefined);
export const importSteamAppIdSchema = positiveNumericStringId("Steam App ID must be a positive whole number")
    .transform(v => v ?? undefined);
