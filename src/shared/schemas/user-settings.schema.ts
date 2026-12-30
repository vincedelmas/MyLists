import * as z from "zod";
import {ALL_MEDIA_TYPES, TOGGLEABLE_MEDIA_TYPES, type ToggleableMediaType} from "@/shared/media-definitions/definition.registry";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType} from "@/shared/utils/enums";
import {mediaCoverUpdateSchema, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, usernameSchema} from "@/shared/schemas/common.schema";


export const PROFILE_MAX_HIGHLIGHTED_MEDIA = 6;
export const HIGHLIGHTED_MEDIA_DEFAULT_TITLE = "Highlighted Media";
export const HIGHLIGHTED_MEDIA_TABS = ["overview", ...ALL_MEDIA_TYPES] as const;


export type HighlightedMediaTab = "overview" | MediaType;
export type GeneralSettings = z.infer<typeof generalSettingsSchema>;
export type DeleteAccountForm = z.infer<typeof deleteAccountSchema>;
export type HighlightedMediaRef = HighlightedMediaTabConfig["items"][number];
export type HighlightedMediaTabConfig = HighlightedMediaSettings["overview"];
export type ProfileCustomizationSettings = z.infer<typeof profileCustomizationSettingsSchema>;
export type HighlightedMediaSettings = Pick<ProfileCustomizationSettings, HighlightedMediaTab>;


const highlightedTabFieldSchema = z.object({
    mode: z.enum(["random", "curated", "disabled"]),
    items: z.array(z.object({
        mediaId: z.number().int().positive(),
        mediaType: z.enum(MediaType),
    })).max(PROFILE_MAX_HIGHLIGHTED_MEDIA).default([]),
    title: z.string().trim().max(50)
        .transform((value) => value || HIGHLIGHTED_MEDIA_DEFAULT_TITLE)
        .default(HIGHLIGHTED_MEDIA_DEFAULT_TITLE),
}).default(() => ({
    items: [],
    mode: "random" as const,
    title: HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
}));

const mediaHighlightedTabFields = Object.fromEntries(
    ALL_MEDIA_TYPES.map((mt) => [mt, highlightedTabFieldSchema]),
) as Record<MediaType, typeof highlightedTabFieldSchema>;

export const profileCustomizationSettingsSchema = z.object({
    overview: highlightedTabFieldSchema,
    ...mediaHighlightedTabFields,
    showContinue: z.boolean(),
    showMediaOfYear: z.boolean(),
}).superRefine((settings, ctx) => {
    for (const tab of HIGHLIGHTED_MEDIA_TABS) {
        const tabConfig = settings[tab];

        if (tabConfig.mode === "curated" && tabConfig.items.length === 0) {
            ctx.addIssue({
                code: "custom",
                path: [tab, "items"],
                message: "Add at least 1 item or switch this tab back to Random or Disabled.",
            });
        }

        if (tab !== "overview") {
            tabConfig.items.forEach((item, index) => {
                if (item.mediaType !== tab) {
                    ctx.addIssue({
                        code: "custom",
                        path: [tab, "items", index, "mediaType"],
                        message: "Items must match the media type of this tab.",
                    });
                }
            });
        }
    }
});

export const generalSettingsSchema = z.object({
    privacy: z.enum(PrivacyType),
    profileImage: mediaCoverUpdateSchema.shape.imageFile,
    backgroundImage: mediaCoverUpdateSchema.shape.imageFile,
    username: usernameSchema,
});

const toggleableActiveFields = Object.fromEntries(
    TOGGLEABLE_MEDIA_TYPES.map((mt) => [mt, z.boolean()]),
) as Record<ToggleableMediaType, z.ZodBoolean>;

export const mediaListSettingsSchema = z.object({
    activeMediaTypes: z.object(toggleableActiveFields),
    gridListView: z.boolean(),
    hideAggregateRatings: z.boolean(),
    ratingSystem: z.enum(RatingSystemType),
    searchSelector: z.enum(ApiProviderType),
    autoMoveCompletedTvToOnHold: z.boolean(),
    releaseNotificationsEnabled: z.record(z.enum(MediaType), z.boolean()),
});

export const highlightedMediaSearchSchema = z.object({
    activeOnly: z.boolean().optional(),
    tab: z.enum(HIGHLIGHTED_MEDIA_TABS),
    query: z.string().trim().min(2).max(100),
});

export const passwordSettingsSchema = z.object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z.string()
        .min(1, "Password is required.")
        .min(PASSWORD_MIN_LENGTH, `The password is too short (${PASSWORD_MIN_LENGTH} min).`)
        .max(PASSWORD_MAX_LENGTH, `The password is too long (${PASSWORD_MAX_LENGTH} max).`),
    confirmNewPassword: z.string().min(1, "Please confirm your password."),
}).refine((data) => data.newPassword === data.confirmNewPassword, {
    error: "Passwords do not match.",
    path: ["confirmNewPassword"],
});

export const deleteAccountSchema = z.object({
    currentPassword: z.string().min(1, "Current password is required.").optional(),
    confirmation: z.string().optional(),
});
