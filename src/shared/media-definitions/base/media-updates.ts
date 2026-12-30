import * as z from "zod";
import {emptyStringToNull} from "@/shared/utils/formatting/text";
import {isValidActivityDate} from "@/shared/utils/formatting/date";
import {GamesPlatformsEnum, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {
    COMMENT_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    MIN_ACTIVITY_DATE,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    REDO_MAX,
} from "@/shared/utils/constants";


const ratingFieldSchema = z.number().min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX);
const redoFieldSchema = z.number().int().min(0).max(REDO_MAX);
const progressFieldSchema = z.number().int().min(0).max(PROGRESS_MAX, `Progress cannot exceed ${PROGRESS_MAX}!`);
const seasonNumberFieldSchema = z.number().int().min(1).max(PROGRESS_MAX);
const uniqueBySeason = <T extends { season: number }>(rows: readonly T[]) => new Set(rows.map(r => r.season)).size === rows.length;

const loggedAtSchema = z.preprocess(value => typeof value === "string" ? value.trim() : value, z.iso.date())
    .refine(isValidActivityDate, `Date must be between ${MIN_ACTIVITY_DATE} and today.`)
    .optional();


export const loggedActivityUpdateTypes = new Set<UpdateType>([
    UpdateType.TV, UpdateType.PAGE, UpdateType.REDO, UpdateType.STATUS, UpdateType.CHAPTER, UpdateType.PLAYTIME,
]);


export const createMediaStatusSchema = (mediaType: MediaType, allowedStatuses: readonly Status[]) => {
    return z.enum(allowedStatuses, {
        error: `Status is not valid for ${mediaType}. Allowed statuses are: ${allowedStatuses.join(", ")}`,
    });
};


export const refineGameAchievementsPair = (
    data: { achievementsUnlocked?: number | null; achievementsTotal?: number | null },
    ctx: z.RefinementCtx,
) => {
    const total = data.achievementsTotal ?? null;
    const unlocked = data.achievementsUnlocked ?? null;
    if (unlocked === null && total === null) return;

    if (unlocked === null || total === null) {
        ctx.addIssue({ code: "custom", path: ["achievementsUnlocked"], message: "Provide both unlocked and total achievements, or clear both." });
    }
    else if (total < 1) {
        ctx.addIssue({ code: "custom", path: ["achievementsTotal"], message: "Total achievements must be at least 1." });
    }
    else if (unlocked > total) {
        ctx.addIssue({ code: "custom", path: ["achievementsUnlocked"], message: "Unlocked achievements cannot exceed total achievements." });
    }
};


const favoriteUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.FAVORITE),
    favorite: z.boolean(),
});

const commentUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.COMMENT),
    comment: z.preprocess(emptyStringToNull, z.string().max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters`).nullable()),
});

export const createCommonUpdateSchemas = (mediaType: MediaType, allowedStatuses: readonly Status[]) => [
    z.strictObject({
        type: z.literal(UpdateType.STATUS),
        status: createMediaStatusSchema(mediaType, allowedStatuses),
        loggedAt: loggedAtSchema,
    }),
    favoriteUpdateSchema,
    commentUpdateSchema,
] as const;

export const scalarRatingUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.RATING),
    rating: z.number({
        error: (issue) => issue.input === undefined ? "Season updates are only available for TV." : undefined,
    }).min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX).nullable(),
});

export const scalarRedoUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.REDO),
    loggedAt: loggedAtSchema,
    redo: redoFieldSchema,
});

export const tvRatingUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.RATING),
    rating: ratingFieldSchema.nullable().optional(),
    seasonRating: z.object({ season: seasonNumberFieldSchema, rating: ratingFieldSchema.nullable() }).optional(),
}).refine(d => (d.rating !== undefined) !== (d.seasonRating !== undefined), "Provide either rating or seasonRating.")
    .transform((d):
        | { type: typeof UpdateType.RATING; rating: number | null }
        | { type: typeof UpdateType.RATING; seasonRating: { season: number; rating: number | null } } => (
        d.seasonRating !== undefined ? { type: d.type, seasonRating: d.seasonRating } : { type: d.type, rating: d.rating ?? null }
    ));

const tvSeasonRedosFieldSchema = z.array(
    z.object({ season: seasonNumberFieldSchema, redo: redoFieldSchema }),
    { error: "TV rewatches require season numbers." },
).min(1).max(PROGRESS_MAX).refine(uniqueBySeason, "Duplicate season numbers.");

export const tvRedoUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.REDO),
    loggedAt: loggedAtSchema,
    seasonRedos: tvSeasonRedosFieldSchema,
});

export const tvProgressUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.TV),
    loggedAt: loggedAtSchema,
    currentSeason: z.number().int().min(1).max(PROGRESS_MAX, `Progress cannot exceed ${PROGRESS_MAX}!`).optional(),
    currentEpisode: progressFieldSchema.optional(),
}).refine(d => d.currentSeason !== undefined || d.currentEpisode !== undefined, "Provide currentSeason, currentEpisode, or both.");

export const pageUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.PAGE),
    actualPage: progressFieldSchema,
    loggedAt: loggedAtSchema,
});

export const chapterUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.CHAPTER),
    currentChapter: progressFieldSchema,
    loggedAt: loggedAtSchema,
});

export const playtimeUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.PLAYTIME),
    playtime: z.number().min(0).max(PLAYTIME_MAX_MINUTES, `Playtime cannot exceed ${PLAYTIME_MAX_MINUTES}!`),
    loggedAt: loggedAtSchema,
});

export const platformUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.PLATFORM),
    platform: z.enum(GamesPlatformsEnum).nullable(),
});

export const achievementsUpdateSchema = z.strictObject({
    type: z.literal(UpdateType.ACHIEVEMENTS),
    achievementsTotal: z.number().int().min(1).max(PROGRESS_MAX).nullable(),
    achievementsUnlocked: z.number().int().min(0).max(PROGRESS_MAX).nullable(),
}).superRefine(refineGameAchievementsPair);

export const allMediaUpdatePayloadSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal(UpdateType.STATUS), status: z.enum(Status), loggedAt: loggedAtSchema }),
    favoriteUpdateSchema,
    commentUpdateSchema,
    tvRatingUpdateSchema,
    z.strictObject({
        type: z.literal(UpdateType.REDO),
        loggedAt: loggedAtSchema,
        redo: redoFieldSchema.optional(),
        seasonRedos: tvSeasonRedosFieldSchema.optional(),
    }).refine(d => (d.redo !== undefined) !== (d.seasonRedos !== undefined), "Provide either redo or seasonRedos.")
        .transform((d):
            | { type: typeof UpdateType.REDO; loggedAt?: string; redo: number }
            | { type: typeof UpdateType.REDO; loggedAt?: string; seasonRedos: { season: number; redo: number }[] } => {
            const loggedAt = d.loggedAt !== undefined ? { loggedAt: d.loggedAt } : {};
            return d.seasonRedos !== undefined ? { type: d.type, ...loggedAt, seasonRedos: d.seasonRedos } : { type: d.type, ...loggedAt, redo: d.redo! };
        }),
    tvProgressUpdateSchema,
    pageUpdateSchema,
    chapterUpdateSchema,
    playtimeUpdateSchema,
    platformUpdateSchema,
    achievementsUpdateSchema,
]);
