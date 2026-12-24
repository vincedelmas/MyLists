import {APIError} from "better-auth/api";
import {auth} from "@/server/core/auth/auth";
import {MediaType} from "@/shared/utils/enums";
import {user} from "@/server/database/schema";
import {clearAdminCookie} from "@/server/core/auth/admin-auth";
import {getUserStatsCacheKey} from "@/server/core/cache/cache-keys";
import {withTransaction} from "@/server/database/async-storage";
import {saveUploadedImage} from "@/server/core/images/image-saver";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {formatMyListsJsonExport} from "@/server/domain/imports/mylists-format";
import {mediaTypeSchema} from "@/shared/schemas/common.schema";
import {authedProcedure} from "@/server/rpc/procedures";
import {
    deleteAccountSchema,
    generalSettingsSchema,
    highlightedMediaSearchSchema,
    mediaListSettingsSchema,
    passwordSettingsSchema,
    profileCustomizationSettingsSchema,
} from "@/shared/schemas/user-settings.schema";


export const settingsRouter = {
    updateGeneral: authedProcedure
        .input(generalSettingsSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const accountService = container.services.account;
            const updatesToApply: Partial<typeof user.$inferInsert> = { privacy: input.privacy };

            if (input.username !== currentUser.name.trim()) {
                accountService.findUserByName(input.username);
                updatesToApply.name = input.username;
            }

            if (input.profileImage) {
                updatesToApply.image = await saveUploadedImage({
                    file: input.profileImage,
                    dirSaveName: "profile-covers",
                    resize: { width: 300, height: 300 },
                });
            }

            if (input.backgroundImage) {
                updatesToApply.backgroundImage = await saveUploadedImage({
                    file: input.backgroundImage,
                    dirSaveName: "profile-back-covers",
                    resize: { height: 256 },
                });
            }

            accountService.updateUserSettings(currentUser.id, updatesToApply);
        }),

    updateMediaLists: authedProcedure
        .input(mediaListSettingsSchema)
        .handler(async ({ input, context: { container, currentUser } }) => {
            const accountService = container.services.account;
            const statsService = container.services.stats;

            const toUpdateInUserStats: Partial<Record<MediaType, boolean>> = {
                anime: input.anime,
                games: input.games,
                books: input.books,
                manga: input.manga,
            };

            const toUpdateInUser = {
                ratingSystem: input.ratingSystem,
                gridListView: input.gridListView,
                searchSelector: input.searchSelector,
                hideAggregateRatings: input.hideAggregateRatings,
                autoMoveCompletedTvToOnHold: input.autoMoveCompletedTvToOnHold,
            };

            const { enabledMediaTypes, disabledMediaTypes } = withTransaction(() => {
                accountService.updateUserSettings(currentUser.id, toUpdateInUser);
                return statsService.updateUserMediaListSettings(currentUser.id, toUpdateInUserStats, input.releaseNotificationsEnabled);
            });

            // Recompute user's overview stats
            await container.cacheManager.del(getUserStatsCacheKey(currentUser.id, "overview"));

            const unlockedAchievements = await container.services.achievements.evaluateEvent(currentUser.id, {
                enabledMediaTypes,
                disabledMediaTypes,
                type: "media-settings-changed",
            });

            return { unlockedAchievements };
        }),

    getProfileCustom: authedProcedure.handler(async ({ context: { container, currentUser } }) => {
        const profileService = container.services.profile;

        const [previews, settings, showContinue, showMediaOfYear] = await Promise.all([
            profileService.resolveHighlightedMedia(currentUser.id),
            profileService.getHighlightedMediaSettings(currentUser.id),
            profileService.getContinueVisibility(currentUser.id),
            profileService.getMediaOfYearVisibility(currentUser.id),
        ]);

        return { previews, settings: { ...settings, showContinue, showMediaOfYear } };
    }),

    searchProfileCustom: authedProcedure
        .input(highlightedMediaSearchSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.services.profile.searchHighlightedMedia(currentUser.id, input.tab, input.query, input.activeOnly);
        }),

    updateProfileCustom: authedProcedure
        .input(profileCustomizationSettingsSchema)
        .handler(({ input, context: { container, currentUser } }) => {
            return container.services.profile.saveProfileCustomSettings(currentUser.id, input);
        }),

    exportListCsv: authedProcedure
        .input(mediaTypeSchema)
        .handler(({ input: { mediaType }, context: { container, currentUser } }) => {
            return container.registries.mediaService.get(mediaType).exportMediaList(currentUser.id);
        }),

    exportAllJson: authedProcedure.handler(async ({ context: { container, currentUser } }) => {
        const lists = await Promise.all(
            ALL_MEDIA_TYPES.map((mediaType) => container.registries.mediaService.get(mediaType).exportMediaList(currentUser.id)),
        );

        return formatMyListsJsonExport(lists.flat());
    }),

    changePassword: authedProcedure
        .input(passwordSettingsSchema)
        .handler(async ({ input: { newPassword, currentPassword }, context, errors }) => {
            try {
                const { headers } = await auth.api.changePassword({
                    returnHeaders: true,
                    headers: context.reqHeaders ?? new Headers(),
                    body: { newPassword, currentPassword, revokeOtherSessions: true },
                });

                for (const cookie of headers.getSetCookie()) {
                    context.resHeaders?.append("set-cookie", cookie);
                }
            }
            catch (error) {
                if (!(error instanceof APIError) || error.body?.code !== "INVALID_PASSWORD") {
                    throw error;
                }

                throw errors.VALIDATION_ERROR({
                    data: { field: "currentPassword" },
                    message: "Current password incorrect",
                });
            }
        }),

    getAccountSecurity: authedProcedure.handler(({ context: { container, currentUser } }) => {
        return container.services.account.getAccountSecurity(currentUser.id);
    }),

    deleteAccount: authedProcedure
        .input(deleteAccountSchema)
        .handler(async ({ input: { currentPassword, confirmation }, context, errors }) => {
            const { container, currentUser } = context;
            const accountService = container.services.account;
            const { hasPassword, providers } = accountService.getAccountSecurity(currentUser.id);

            if (hasPassword || providers.length === 0) {
                if (!currentPassword) {
                    throw errors.VALIDATION_ERROR({
                        data: { field: "currentPassword" },
                        message: "Current password is required",
                    });
                }

                try {
                    await auth.api.verifyPassword({
                        headers: context.reqHeaders ?? new Headers(),
                        body: { password: currentPassword },
                    });
                }
                catch (error) {
                    if (!(error instanceof APIError) || error.body?.code !== "INVALID_PASSWORD") {
                        throw error;
                    }

                    throw errors.VALIDATION_ERROR({
                        data: { field: "currentPassword" },
                        message: "Current password incorrect",
                    });
                }
            }

            if (!hasPassword && providers.length > 0 && confirmation !== "DELETE") {
                throw errors.VALIDATION_ERROR({
                    data: { field: "confirmation" },
                    message: "Type DELETE to confirm account deletion.",
                });
            }

            const result = accountService.deleteUserAccount({ userId: currentUser.id, type: "manual" });
            clearAdminCookie(context.resHeaders);

            return result;
        }),

    toggleFeatureFlag: authedProcedure.handler(({ context: { container, currentUser } }) => {
        return container.services.account.updateFeatureFlag(currentUser.id);
    }),
};
