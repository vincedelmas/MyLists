import {APIError} from "better-auth/api";
import {auth} from "@/server/core/auth/auth";
import {MediaType} from "@/shared/utils/enums";
import {authedProcedure} from "@/server/rpc/procedures";
import {clearAdminCookie} from "@/server/core/auth/admin-auth";
import {mediaTypeSchema} from "@/shared/schemas/common.schema";
import {getCacheManager} from "@/server/core/cache/cache-manager";
import {saveUploadedImage} from "@/server/core/images/image-saver";
import {getUserStatsCacheKey} from "@/server/core/cache/cache-keys";
import * as statsMutations from "@/server/domain/stats/stats.mutations";
import * as profileReads from "@/server/domain/profile/profile.reads";
import * as accountReads from "@/server/domain/account/account.reads";
import {getMediaModule} from "@/server/domain/media/media.registries";
import * as accountMutations from "@/server/domain/account/account.mutations";
import * as profileMutations from "@/server/domain/profile/profile.mutations";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {formatMyListsJsonExport} from "@/server/domain/imports/mylists-format";
import * as achievementService from "@/server/domain/achievements/achievements.service";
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
        .handler(async ({ input, context: { currentUser } }) => {
            const updatesToApply: accountMutations.UserSettingsUpdate = { privacy: input.privacy };

            if (input.username !== currentUser.name.trim()) {
                accountReads.assertUsernameAvailable(input.username);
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

            accountMutations.updateUserSettings(currentUser.id, updatesToApply);
        }),

    updateMediaLists: authedProcedure
        .input(mediaListSettingsSchema)
        .handler(async ({ input, context: { currentUser } }) => {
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

            const { enabledMediaTypes, disabledMediaTypes } = statsMutations.updateUserAndMediaListSettings(
                currentUser.id,
                toUpdateInUser,
                toUpdateInUserStats,
                input.releaseNotificationsEnabled,
            );

            // Recompute user's overview stats
            await getCacheManager().del(getUserStatsCacheKey(currentUser.id, "overview"));

            const unlockedAchievements = await achievementService.evaluateEvent(currentUser.id, {
                enabledMediaTypes,
                disabledMediaTypes,
                type: "media-settings-changed",
            });

            return { unlockedAchievements };
        }),

    getProfileCustom: authedProcedure.handler(({ context: { currentUser } }) => {
        const settings = profileReads.getHighlightedMediaSettings(currentUser.id);
        const previews = profileReads.resolveCuratedMediaPreviews(currentUser.id, settings);
        const showContinue = profileReads.getContinueVisibility(currentUser.id);
        const showMediaOfYear = profileReads.getMediaOfYearVisibility(currentUser.id);

        return { previews, settings: { ...settings, showContinue, showMediaOfYear } };
    }),

    searchProfileCustom: authedProcedure
        .input(highlightedMediaSearchSchema)
        .handler(({ input, context: { currentUser } }) => {
            return profileReads.searchHighlightedMedia(currentUser.id, input.tab, input.query, input.activeOnly);
        }),

    updateProfileCustom: authedProcedure
        .input(profileCustomizationSettingsSchema)
        .handler(({ input, context: { currentUser } }) => {
            return profileMutations.saveProfileCustomSettings(currentUser.id, input);
        }),

    exportListCsv: authedProcedure
        .input(mediaTypeSchema)
        .handler(({ input: { mediaType }, context: { currentUser } }) => {
            return getMediaModule(mediaType).reads.exportMediaList(currentUser.id);
        }),

    exportAllJson: authedProcedure.handler(({ context: { currentUser } }) => {
        const lists = ALL_MEDIA_TYPES.map((mediaType) => getMediaModule(mediaType).reads.exportMediaList(currentUser.id));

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

    getAccountSecurity: authedProcedure.handler(({ context: { currentUser } }) => {
        return accountReads.getAccountSecurity(currentUser.id);
    }),

    deleteAccount: authedProcedure
        .input(deleteAccountSchema)
        .handler(async ({ input: { currentPassword, confirmation }, context, errors }) => {
            const { currentUser } = context;
            const { hasPassword, providers } = accountReads.getAccountSecurity(currentUser.id);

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

            const result = accountMutations.deleteUserAccount({ userId: currentUser.id, type: "manual" });
            clearAdminCookie(context.resHeaders);

            return result;
        }),

    toggleFeatureFlag: authedProcedure.handler(({ context: { currentUser } }) => {
        accountMutations.updateFeatureFlag(currentUser.id);
    }),
};
