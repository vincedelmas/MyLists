import * as z from "zod";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType} from "@/lib/utils/enums";
import {
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HIGHLIGHTED_MEDIA_TABS,
    type HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
} from "@/lib/types/profile-custom.types";
import {
    imageFileSchema,
    mediaTypeFieldSchema,
    passwordFieldSchema,
    positiveIntFieldSchema,
    usernameSchema,
} from "@/lib/schemas/common.schema";


export type GeneralSettings = z.infer<typeof generalSettingsSchema>;
export type DeleteAccountForm = z.infer<typeof deleteAccountSchema>;
export type PasswordSettingsForm = z.infer<typeof passwordSettingsFormSchema>;
export type HighlightedMediaRef = z.infer<typeof highlightedMediaRefSchema>;
export type HighlightedMediaTabConfig = z.infer<typeof highlightedMediaTabConfigSchema>;
export type HighlightedMediaSettings = z.infer<typeof highlightedMediaSettingsBaseSchema>;
export type ProfileCustomizationSettings = z.infer<typeof profileCustomizationSettingsSchema>;


const highlightedMediaRefSchema = z.object({
    mediaId: positiveIntFieldSchema,
    mediaType: mediaTypeFieldSchema,
});

const highlightedMediaTabConfigSchema = z.object({
    mode: z.enum(["random", "curated", "disabled"]),
    items: z.array(highlightedMediaRefSchema).max(PROFILE_MAX_HIGHLIGHTED_MEDIA).default([]),
    title: z.string().trim().max(50)
        .transform((value) => value || HIGHLIGHTED_MEDIA_DEFAULT_TITLE)
        .default(HIGHLIGHTED_MEDIA_DEFAULT_TITLE),
});

const createDefaultTabConfig = (): HighlightedMediaTabConfig => ({
    items: [],
    mode: "random",
    title: HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
});

const highlightedTabFieldSchema = highlightedMediaTabConfigSchema.default(createDefaultTabConfig);

const highlightedMediaSettingsBaseSchema = z.object({
    overview: highlightedTabFieldSchema,
    [MediaType.SERIES]: highlightedTabFieldSchema,
    [MediaType.ANIME]: highlightedTabFieldSchema,
    [MediaType.MOVIES]: highlightedTabFieldSchema,
    [MediaType.BOOKS]: highlightedTabFieldSchema,
    [MediaType.GAMES]: highlightedTabFieldSchema,
    [MediaType.MANGA]: highlightedTabFieldSchema,
} satisfies Record<HighlightedMediaTab, typeof highlightedTabFieldSchema>);

const refineHighlightedMediaSettings = (settings: HighlightedMediaSettings, ctx: z.RefinementCtx) => {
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
};

export const profileCustomizationSettingsSchema = highlightedMediaSettingsBaseSchema.extend({
    showContinue: z.boolean(),
    showMediaOfYear: z.boolean(),
}).superRefine(refineHighlightedMediaSettings);

export const generalSettingsSchema = z.object({
    privacy: z.enum(PrivacyType),
    profileImage: imageFileSchema.optional(),
    backgroundImage: imageFileSchema.optional(),
    username: usernameSchema,
});

export const mediaListSettingsSchema = z.object({
    anime: z.boolean(),
    games: z.boolean(),
    manga: z.boolean(),
    books: z.boolean(),
    gridListView: z.boolean(),
    hideAggregateRatings: z.boolean(),
    ratingSystem: z.enum(RatingSystemType),
    searchSelector: z.enum(ApiProviderType),
    autoMoveCompletedTvToOnHold: z.boolean(),
    releaseNotificationsEnabled: z.record(mediaTypeFieldSchema, z.boolean()),
});

export const highlightedMediaSearchSchema = z.object({
    activeOnly: z.boolean().optional(),
    tab: z.enum(HIGHLIGHTED_MEDIA_TABS),
    query: z.string().trim().min(2).max(100),
});

export const passwordSettingsSchema = z.object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: passwordFieldSchema,
});

export const deleteAccountSchema = z.object({
    currentPassword: z.string().min(1, "Current password is required.").optional(),
    confirmation: z.string().optional(),
});

export const passwordSettingsFormSchema = passwordSettingsSchema.extend({
    confirmNewPassword: z.string().min(1, "Please confirm your password."),
}).refine((data) => data.newPassword === data.confirmNewPassword, {
    error: "Passwords do not match.",
    path: ["confirmNewPassword"],
});

export const downloadListAsCsvSchema = z.object({
    selectedList: mediaTypeFieldSchema,
});
