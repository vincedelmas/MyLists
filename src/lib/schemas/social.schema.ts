import * as z from "zod";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTabSearchSchema,
    optionalTrimmedSearchFieldSchema,
    paginationSchema,
} from "@/lib/schemas/common.schema";


export type NotifTab = z.infer<typeof notificationSchema>["type"];
export type TasteMatchesSearch = z.infer<typeof tasteMatchesSearchSchema>;


export const followUserSchema = z.object({
    targetUserId: coercedPositiveIntFieldSchema,
});

export const respondToFollowRequestSchema = z.object({
    action: z.enum(["accept", "decline"]),
    followerId: coercedPositiveIntFieldSchema,
});

export const removeFollowerSchema = z.object({
    followerId: coercedPositiveIntFieldSchema,
});

export const tasteMatchesSearchSchema = paginationSchema.extend({
    search: optionalTrimmedSearchFieldSchema,
    activeTab: mediaTabSearchSchema.shape.activeTab,
    sorting: z.enum(["match", "overlap"]).default("match").catch("match"),
    hideFollowed: coercedBooleanFieldSchema.default(false).catch(false),
});

export const notificationSchema = z.object({
    type: z.enum(["media", "social"]),
});

export const notificationIdSchema = z.object({
    notificationId: coercedPositiveIntFieldSchema,
});
