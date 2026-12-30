import * as z from "zod";
import {isTvMediaType, MediaType, Status, TagAction, UpdateType} from "@/shared/utils/enums";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/shared/utils/constants";
import {allMediaUpdatePayloadSchema, createMediaStatusSchema} from "@/shared/media-definitions/base/media-updates";
import {getMediaDefinition, RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTypeMediaIdSchema,
    YEAR_MONTH_REGEX,
} from "@/shared/schemas/common.schema";


export type TvSeasonState = { season: number; redo: number; rating: number | null };
export type TvSeasonDetails = TvSeasonState & { episodes: number | null };
export type EditUserTag = z.infer<typeof editUserTagSchema>;
export type UpdateUserMedia = z.infer<typeof updateUserMediaSchema>;


export const mediaStatusSchema = (mediaType: MediaType) => {
    return createMediaStatusSchema(mediaType, getMediaDefinition(mediaType).statuses);
};


export const tvSeasonsQuerySchema = z.object({
    userId: z.number().int().positive(),
    mediaId: z.number().int().positive(),
    mediaType: z.enum([MediaType.SERIES, MediaType.ANIME]),
});


export const updateUserMediaNotificationsSchema = mediaTypeMediaIdSchema.extend({
    mediaType: z.enum(RELEASE_NOTIFICATION_MEDIA_TYPES),
    releaseNotificationsEnabled: z.boolean(),
});

export const addMediaToListSchema = mediaTypeMediaIdSchema.extend({
    status: z.enum(Status).optional(),
}).superRefine((data, ctx) => {
    if (!data.status) return;
    const result = mediaStatusSchema(data.mediaType).safeParse(data.status);
    if (!result.success) {
        ctx.addIssue({
            code: "custom",
            path: ["status"],
            message: result.error.issues[0]?.message ?? "Status is not valid for this media type.",
        });
    }
});


export const updateUserMediaSchema = z.strictObject({
    ...mediaTypeMediaIdSchema.shape,
    activityCorrection: z.strictObject({
        version: z.string().length(64),
        keepHistory: z.boolean().optional(),
        startMonth: z.string().regex(YEAR_MONTH_REGEX, "Use YYYY-MM format.").optional(),
    }).optional(),
    payload: allMediaUpdatePayloadSchema,
}).superRefine(({ mediaType, payload }, ctx) => {
    if (ctx.issues.length > 0) return;

    const result = getMediaDefinition(mediaType).updatePayloadSchema.safeParse(payload);
    if (result.success) return;

    if (!isTvMediaType(mediaType)) {
        if (payload.type === UpdateType.RATING && "seasonRating" in payload) {
            ctx.addIssue({ code: "custom", path: ["payload", "seasonRating"], message: "Season updates are only available for TV." });
            return;
        }
        if (payload.type === UpdateType.REDO && "seasonRedos" in payload) {
            ctx.addIssue({ code: "custom", path: ["payload", "seasonRedos"], message: "Season updates are only available for TV." });
            return;
        }
    }

    for (const issue of result.error.issues) {
        ctx.addIssue({
            code: "custom",
            message: issue.message,
            path: ["payload", ...issue.path],
        });
    }
});

export const deleteUserUpdatesSchema = z.object({
    returnData: coercedBooleanFieldSchema.default(false),
    updateIds: z.array(z.number().int().positive()).min(1).max(200),
});

export const editUserTagSchema = z.object({
    action: z.enum(TagAction),
    mediaType: z.enum(MediaType),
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
