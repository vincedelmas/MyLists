import * as z from "zod";
import {emptyStringToNull} from "@/lib/utils/formatting/text";
import {isValidActivityDate} from "@/lib/utils/media/activity";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {GamesPlatformsEnum, MediaType, Status, TagAction, UpdateType} from "@/lib/utils/enums";
import {
    COMMENT_MAX_LENGTH,
    MEDIA_FILTER_NAME_MAX_LENGTH,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
    MIN_ACTIVITY_DATE,
    PLAYTIME_MAX_MINUTES,
    PROGRESS_MAX,
    REDO_MAX,
} from "@/lib/utils/constants";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaCoverUpdateBaseSchema,
    mediaTypeFieldSchema,
    mediaTypeMediaIdSchema,
    positiveIntFieldSchema,
    withCoverUpdateValidation,
    yearMonthSchema,
} from "@/lib/schemas/common.schema";


export type TvSeasonState = z.infer<typeof tvSeasonStateSchema>;
export type TvSeasonDetails = TvSeasonState & { episodes: number | null };
export type EditUserTag = z.infer<typeof editUserTagSchema>;
export type UpdateUserMedia = z.infer<typeof updateUserMediaSchema>;
export type UpdateUserCustomCover = z.infer<typeof updateUserCustomCoverSchema>;


export const mediaStatusSchema = (mediaType: MediaType) => {
    const allowedStatuses = getMediaDefinition(mediaType).statuses;
    return z.enum(allowedStatuses, {
        error: `Status is not valid for ${mediaType}. Allowed statuses are: ${allowedStatuses.join(", ")}`,
    });
};


const mediaRatingSchema = z.number().min(MEDIA_RATING_MIN).max(MEDIA_RATING_MAX);
const mediaRedoSchema = z.number().int().min(0).max(REDO_MAX);
const mediaProgressSchema = z.number().int().min(0).max(PROGRESS_MAX, `Progress cannot exceed ${PROGRESS_MAX}!`);
const uniqueBySeason = <T extends { season: number }>(rows: readonly T[]) => new Set(rows.map(r => r.season)).size === rows.length;

const tvSeasonStateSchema = z.object({
    redo: mediaRedoSchema,
    season: z.number().int().min(1).max(PROGRESS_MAX),
    rating: mediaRatingSchema.nullable(),
});

export const tvSeasonStatesSchema = z.array(tvSeasonStateSchema)
    .max(PROGRESS_MAX)
    .refine(uniqueBySeason, "Duplicate season numbers.");

export const tvSeasonsQuerySchema = z.object({
    userId: positiveIntFieldSchema,
    mediaId: positiveIntFieldSchema,
    mediaType: z.enum([MediaType.SERIES, MediaType.ANIME]),
});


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


const loggedAtSchema = z.preprocess(value => typeof value === "string" ? value.trim() : value, z.iso.date())
    .refine(isValidActivityDate, `Date must be between ${MIN_ACTIVITY_DATE} and today.`)
    .optional();

export const loggedActivityUpdateTypes = new Set<UpdateType>([
    UpdateType.TV, UpdateType.PAGE, UpdateType.REDO, UpdateType.STATUS, UpdateType.CHAPTER, UpdateType.PLAYTIME,
]);

const validateStatusForMediaType = (mediaType: MediaType, status: Status, ctx: z.RefinementCtx, path: (string | number)[]) => {
    const result = mediaStatusSchema(mediaType).safeParse(status);
    if (!result.success) {
        ctx.addIssue({ path, code: "custom", message: result.error.issues[0]?.message ?? "Status is not valid for this media type." });
    }
};


export const updateUserCustomCoverSchema = withCoverUpdateValidation(
    mediaCoverUpdateBaseSchema.extend({ remove: coercedBooleanFieldSchema.default(false) }),
    "Provide an image link, upload a file, or choose remove.",
);

export const updateUserMediaNotificationsSchema = mediaTypeMediaIdSchema.extend({
    releaseNotificationsEnabled: z.boolean(),
});

export const addMediaToListSchema = mediaTypeMediaIdSchema.extend({
    status: z.enum(Status).optional(),
}).superRefine((data, ctx) => {
    if (data.status) validateStatusForMediaType(data.mediaType, data.status, ctx, ["status"]);
});


const userMediaUpdatePayloadSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal(UpdateType.STATUS), status: z.enum(Status), loggedAt: loggedAtSchema }),
    z.strictObject({ type: z.literal(UpdateType.PAGE), actualPage: mediaProgressSchema, loggedAt: loggedAtSchema }),
    z.strictObject({ type: z.literal(UpdateType.CHAPTER), currentChapter: mediaProgressSchema, loggedAt: loggedAtSchema }),
    z.strictObject({
        type: z.literal(UpdateType.PLAYTIME),
        playtime: z.number().min(0).max(PLAYTIME_MAX_MINUTES, `Playtime cannot exceed ${PLAYTIME_MAX_MINUTES}!`),
        loggedAt: loggedAtSchema,
    }),
    z.strictObject({ type: z.literal(UpdateType.FAVORITE), favorite: z.boolean() }),
    z.strictObject({ type: z.literal(UpdateType.PLATFORM), platform: z.enum(GamesPlatformsEnum).nullable() }),
    z.strictObject({
        type: z.literal(UpdateType.COMMENT),
        comment: z.preprocess(emptyStringToNull, z.string().max(COMMENT_MAX_LENGTH, `Comment cannot exceed ${COMMENT_MAX_LENGTH} characters`).nullable()),
    }),
    z.strictObject({
        type: z.literal(UpdateType.RATING),
        rating: mediaRatingSchema.nullable().optional(),
        seasonRating: tvSeasonStateSchema.pick({ season: true, rating: true }).optional(),
    }).refine(d => (d.rating !== undefined) !== (d.seasonRating !== undefined), "Provide either rating or seasonRating.")
        .transform((d):
            | { type: typeof UpdateType.RATING; rating: number | null }
            | { type: typeof UpdateType.RATING; seasonRating: Pick<TvSeasonState, "season" | "rating"> } => (
            d.seasonRating !== undefined ? { type: d.type, seasonRating: d.seasonRating } : { type: d.type, rating: d.rating ?? null }
        )),
    z.strictObject({
        type: z.literal(UpdateType.REDO),
        loggedAt: loggedAtSchema,
        redo: mediaRedoSchema.optional(),
        seasonRedos: z.array(tvSeasonStateSchema.pick({ season: true, redo: true }))
            .min(1).max(PROGRESS_MAX).refine(uniqueBySeason, "Duplicate season numbers.").optional(),
    }).refine(d => (d.redo !== undefined) !== (d.seasonRedos !== undefined), "Provide either redo or seasonRedos.")
        .transform((d):
            | { type: typeof UpdateType.REDO; loggedAt?: string; redo: number }
            | { type: typeof UpdateType.REDO; loggedAt?: string; seasonRedos: Pick<TvSeasonState, "season" | "redo">[] } => {
            const loggedAt = d.loggedAt !== undefined ? { loggedAt: d.loggedAt } : {};
            return d.seasonRedos !== undefined ? { type: d.type, ...loggedAt, seasonRedos: d.seasonRedos } : { type: d.type, ...loggedAt, redo: d.redo! };
        }),
    z.strictObject({
        type: z.literal(UpdateType.TV),
        loggedAt: loggedAtSchema,
        currentSeason: z.number().int().min(1).max(PROGRESS_MAX, `Progress cannot exceed ${PROGRESS_MAX}!`).optional(),
        currentEpisode: mediaProgressSchema.optional(),
    }).refine(d => d.currentSeason !== undefined || d.currentEpisode !== undefined, "Provide currentSeason, currentEpisode, or both."),
    z.strictObject({
        type: z.literal(UpdateType.ACHIEVEMENTS),
        achievementsTotal: z.number().int().min(1).max(PROGRESS_MAX).nullable(),
        achievementsUnlocked: z.number().int().min(0).max(PROGRESS_MAX).nullable(),
    }).superRefine(refineGameAchievementsPair),
]);


export const updateUserMediaSchema = z.strictObject({
    ...mediaTypeMediaIdSchema.shape,
    activityCorrection: z.strictObject({
        version: z.string().length(64),
        keepHistory: z.boolean().optional(),
        startMonth: yearMonthSchema.optional(),
    }).optional(),
    payload: userMediaUpdatePayloadSchema,
}).superRefine(({ mediaType, payload }, ctx) => {
    const isTv = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;

    if (((payload.type === UpdateType.RATING && "seasonRating" in payload) || (payload.type === UpdateType.REDO && "seasonRedos" in payload)) && !isTv) {
        ctx.addIssue({ code: "custom", path: ["payload"], message: "Season updates are only available for TV." });
    }
    if (payload.type === UpdateType.REDO && isTv && !("seasonRedos" in payload)) {
        ctx.addIssue({ code: "custom", path: ["payload", "seasonRedos"], message: "TV rewatches require season numbers." });
    }
    if (payload.type === UpdateType.ACHIEVEMENTS && mediaType !== MediaType.GAMES) {
        ctx.addIssue({ code: "custom", path: ["payload"], message: "Achievements are only available for games." });
    }
    if (payload.type === UpdateType.STATUS) {
        validateStatusForMediaType(mediaType, payload.status, ctx, ["payload", "status"]);
    }
});

export const deleteUserUpdatesSchema = z.object({
    updateIds: z.array(positiveIntFieldSchema),
    returnData: coercedBooleanFieldSchema.default(false),
});

export const userTagNamesSchema = z.object({
    mediaType: mediaTypeFieldSchema,
});

export const editUserTagSchema = z.object({
    action: z.enum(TagAction),
    mediaType: mediaTypeFieldSchema,
    mediaId: coercedPositiveIntFieldSchema.optional(),
    tag: z.strictObject({
        name: z.string().max(MEDIA_FILTER_NAME_MAX_LENGTH),
        oldName: z.string().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH).optional(),
    }),
}).refine(d => d.action === TagAction.DELETE_ONE || d.action === TagAction.DELETE_ALL || d.tag.name.trim().length > 0, {
    error: "Tag name is required.", path: ["tag", "name"],
}).refine(d => d.action !== TagAction.RENAME || d.tag.oldName !== undefined, {
    error: "The original tag name is required to rename a tag.", path: ["tag", "oldName"],
}).refine(d => d.action !== TagAction.DELETE_ONE || d.mediaId !== undefined, {
    error: "A media ID is required to remove a tag assignment.", path: ["mediaId"],
});
