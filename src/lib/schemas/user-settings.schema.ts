import * as z from "zod";
import {MAX_IMAGE_BYTES} from "@/lib/utils/constants";
import {ApiProviderType, MediaType, PrivacyType, RatingSystemType} from "@/lib/utils/enums";
import {mediaTypeFieldSchema, mediaTypeMediaIdSchema, usernameSchema} from "@/lib/schemas/common.schema";
import {
    createDefaultHighlightedMediaSettings,
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HIGHLIGHTED_MEDIA_TABS,
    HighlightedMediaRef,
    HighlightedMediaSettings,
    HighlightedMediaTabConfig,
    PROFILE_MAX_HIGHLIGHTED_MEDIA
} from "@/lib/types/profile-custom.types";


export type ListSettings = z.infer<typeof mediaListSettingsSchema>;
export type GeneralSettings = z.infer<typeof generalSettingsSchema>;
export type DeleteAccountForm = z.infer<typeof deleteAccountSchema>;
export type PasswordSettingsForm = z.infer<typeof passwordSettingsFormSchema>;


const highlightedMediaRefSchema = mediaTypeMediaIdSchema satisfies z.core.$ZodType<HighlightedMediaRef>;

const highlightedMediaTabConfigSchema = z.object({
    mode: z.enum(["random", "curated", "disabled"]),
    items: z.array(highlightedMediaRefSchema).max(PROFILE_MAX_HIGHLIGHTED_MEDIA).default([]),
    title: z.string().trim().max(50)
        .transform((value) => value || HIGHLIGHTED_MEDIA_DEFAULT_TITLE)
        .default(HIGHLIGHTED_MEDIA_DEFAULT_TITLE),
}) satisfies z.core.$ZodType<HighlightedMediaTabConfig>;

const highlightedMediaSettingsShape = HIGHLIGHTED_MEDIA_TABS.reduce((acc, tab) => {
    acc[tab] = highlightedMediaTabConfigSchema.default({
        items: [],
        mode: "random",
        title: HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    });
    return acc;
}, {} as Record<(typeof HIGHLIGHTED_MEDIA_TABS)[number], z.ZodDefault<typeof highlightedMediaTabConfigSchema>>);


const highlightedMediaSettingsSchema = z.object(highlightedMediaSettingsShape)
    .default(createDefaultHighlightedMediaSettings())
    .superRefine((settings, ctx) => {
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
                tabConfig.items.forEach((item: { mediaType: MediaType }, index: number) => {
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
    }) as unknown as z.ZodType<HighlightedMediaSettings, HighlightedMediaSettings>;

export const profileCustomizationSettingsSchema = highlightedMediaSettingsSchema.and(z.object({
    showContinue: z.boolean(),
    showMediaOfYear: z.boolean(),
}));

export const generalSettingsSchema = z.object({
    privacy: z.enum(PrivacyType),
    profileImage: z.instanceof(File).optional()
        .refine((file) => !file || file.size <= MAX_IMAGE_BYTES, "Image must be 10MB or smaller."),
    backgroundImage: z.instanceof(File).optional()
        .refine((file) => !file || file.size <= MAX_IMAGE_BYTES, "Image must be 10MB or smaller."),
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
        .min(8, "The password is too short (8 min).")
        .max(128, "The password is too long (128 max)."),
});

export const deleteAccountSchema = passwordSettingsSchema
    .pick({ currentPassword: true })
    .partial()
    .extend({ confirmation: z.string().optional() });

export const passwordSettingsFormSchema = passwordSettingsSchema.extend({
    confirmNewPassword: z.string().min(1, "Please confirm your password."),
}).refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Passwords do not match.",
    path: ["confirmNewPassword"],
});

export const downloadListAsCsvSchema = z.object({
    selectedList: mediaTypeFieldSchema,
});
