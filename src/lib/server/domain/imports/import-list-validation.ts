import * as z from "zod";
import {COMMENT_MAX_LENGTH, PLAYTIME_MAX_MINUTES, PROGRESS_MAX, REDO_MAX} from "@/lib/utils/constants";


export const COMMON_IMPORT_OMIT = {
    id: true,
    userId: true,
    mediaId: true,
    addedAt: true,
    customCover: true,
    lastUpdated: true,
    releaseNotificationsEnabled: true,
} as const;

export const importFavoriteSchema = z.boolean().nullish();

export const importRatingSchema = z.number().min(0).max(10).nullish();

export const nullableImportProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).nullish();

export const importRedoSchema = z.number().int().min(0).max(REDO_MAX).nullish()
    .transform(value => value ?? undefined);

export const importTotalSchema = z.number().int().min(0).max(PROGRESS_MAX).nullish()
    .transform(value => value ?? undefined);

export const importProgressSchema = z.number().int().min(0).max(PROGRESS_MAX).nullish()
    .transform(value => value ?? undefined);

export const importPlaytimeSchema = z.number().int().min(0).max(PLAYTIME_MAX_MINUTES).nullish()
    .transform(value => value ?? undefined);

export const importCommentSchema = z.string()
    .max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters`).nullish()
    .transform(value => (value === undefined ? undefined : value || null));

export const importExternalNumericIdSchema = z.union([z.string(), z.number().int().positive()])
    .transform(value => String(value).trim())
    .pipe(z.string().min(1, "External media ID is required")
        .refine(value => /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)),
            "External media ID must be a positive whole number"))
    .nullish()
    .transform(value => value ?? null);

export const importExternalStringIdSchema = z.string().trim()
    .min(1, "External media ID is required").nullish()
    .transform(value => value ?? null);

export const importImdbIdSchema = z.string().trim()
    .regex(/^tt\d+$/, "IMDb ID must start with tt followed by digits")
    .nullish()
    .transform(value => value ?? undefined);

export const importIsbnSchema = z.string().trim()
    .transform(value => value.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^(?:\d{9}[\dXx]|\d{13})$/, "ISBN must be 10 or 13 characters"))
    .nullish()
    .transform(value => value ?? undefined);

export const importSteamAppIdSchema = z.union([z.string(), z.number().int().positive()])
    .transform(value => String(value).trim())
    .pipe(z.string().regex(/^[1-9]\d*$/, "Steam App ID must be a positive whole number"))
    .nullish()
    .transform(value => value ?? undefined);
