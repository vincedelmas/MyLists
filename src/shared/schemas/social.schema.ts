import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {
    coercedBooleanFieldSchema,
    coercedPositiveIntFieldSchema,
    simpleSearchSchema,
} from "@/shared/schemas/common.schema";


export type NotifTab = z.infer<typeof notificationSchema>["type"];
export type TasteMatchesSearch = z.infer<typeof tasteMatchesSearchSchema>;


export const respondToFollowRequestSchema = z.object({
    action: z.enum(["accept", "decline"]),
    followerId: coercedPositiveIntFieldSchema,
});

export const tasteMatchesSearchSchema = simpleSearchSchema.omit({ mediaType: true }).extend({
    activeTab: z.union([z.literal("all"), z.enum(MediaType)]).default("all").catch("all"),
    sorting: z.enum(["match", "overlap"]).default("match").catch("match"),
    hideFollowed: coercedBooleanFieldSchema.default(false).catch(false),
});

export const notificationSchema = z.object({
    type: z.enum(["media", "social"]),
});
