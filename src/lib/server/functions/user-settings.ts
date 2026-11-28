import {APIError} from "better-auth/api";
import {auth} from "@/lib/server/core/auth";
import {user} from "@/lib/server/database/schema";
import {createServerFn} from "@tanstack/react-start";
import {getRequest} from "@tanstack/react-start/server";
import {getContainer} from "@/lib/server/core/container";
import {ValidationError} from "@/lib/utils/error-classes";
import {clearAdminCookie} from "@/lib/server/core/admin-auth";
import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import {getUserStatsCacheKey} from "@/lib/server/core/cache-keys";
import {withTransaction} from "@/lib/server/database/async-storage";
import {saveUploadedImage} from "@/lib/server/core/images/image-saver";
import {requiredAuthMiddleware} from "@/lib/server/middlewares/authentication";
import {
    deleteAccountSchema,
    DeleteAccountForm,
    downloadListAsCsvSchema,
    generalSettingsSchema,
    highlightedMediaSearchSchema,
    mediaListSettingsSchema,
    PasswordSettingsForm,
    passwordSettingsSchema,
    profileCustomizationSettingsSchema
} from "@/lib/schemas/user-settings.schema";


export const postGeneralSettings = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator((data) => generalSettingsSchema.parse(data instanceof FormData ? Object.fromEntries(data.entries()) : data))
    .handler(async ({ data, context: { currentUser } }) => {
        const accountService = await getContainer().then((c) => c.services.account);
        const updatesToApply: Partial<typeof user.$inferInsert> = { privacy: data.privacy };

        if (data.username !== currentUser.name.trim()) {
            accountService.findUserByName(data.username);
            updatesToApply.name = data.username;
        }

        if (data.profileImage) {
            const profileImageName = await saveUploadedImage({
                file: data.profileImage,
                dirSaveName: "profile-covers",
                resize: { width: 300, height: 300 },
            });
            updatesToApply.image = profileImageName;
        }

        if (data.backgroundImage) {
            const backgroundImageName = await saveUploadedImage({
                file: data.backgroundImage,
                dirSaveName: "profile-back-covers",
                resize: { height: 256 },
            });
            updatesToApply.backgroundImage = backgroundImageName;
        }

        accountService.updateUserSettings(currentUser.id, updatesToApply);
    });


export const postMediaListSettings = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(mediaListSettingsSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const container = await getContainer();
        const accountService = container.services.account;
        const statsService = container.services.stats;

        const toUpdateInUserStats: Partial<Record<MediaType, boolean>> = {
            anime: data.anime,
            games: data.games,
            books: data.books,
            manga: data.manga,
        }

        const toUpdateInUser = {
            ratingSystem: data.ratingSystem,
            gridListView: data.gridListView,
            searchSelector: data.searchSelector,
            hideAggregateRatings: data.hideAggregateRatings,
            autoMoveCompletedTvToOnHold: data.autoMoveCompletedTvToOnHold,
        }

        const previousActiveMediaTypes = new Set(
            container.repositories.achievements.getActiveMediaTypesForUser(currentUser.id),
        );

        withTransaction(() => {
            accountService.updateUserSettings(currentUser.id, toUpdateInUser);
            statsService.updateUserMediaListSettings(currentUser.id, toUpdateInUserStats, data.releaseNotificationsEnabled);
        });

        // Re compute user's overview stats
        await container.cacheManager.del(getUserStatsCacheKey(currentUser.id, "overview"));

        const newlyEnabledMediaTypes = (Object.entries(toUpdateInUserStats) as Array<[MediaType, boolean | undefined]>)
            .filter(([mediaType, enabled]) => enabled === true && !previousActiveMediaTypes.has(mediaType))
            .map(([mediaType]) => mediaType);
        const hasDisabledMediaTypes = (Object.entries(toUpdateInUserStats) as Array<[MediaType, boolean | undefined]>)
            .some(([mediaType, enabled]) => enabled === false && previousActiveMediaTypes.has(mediaType));

        const unlockedAchievements = newlyEnabledMediaTypes.length > 0
            ? await container.services.achievements.evaluateUserCategories(currentUser.id, [
                AchievementCategory.GENERAL,
                AchievementCategory.COMMUNITY,
                AchievementCategory.SECRETS,
                ...newlyEnabledMediaTypes,
            ])
            : hasDisabledMediaTypes
                ? await container.services.achievements.evaluateUserCategories(currentUser.id, [
                    AchievementCategory.GENERAL,
                    AchievementCategory.COMMUNITY,
                ])
                : [];

        return { unlockedAchievements };
    });


export const getProfileCustomSettings = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const profileService = await getContainer().then((c) => c.services.profile);

        const [previews, settings, showContinue] = await Promise.all([
            profileService.resolveHighlightedMedia(currentUser.id),
            profileService.getHighlightedMediaSettings(currentUser.id),
            profileService.getContinueVisibility(currentUser.id),
        ]);

        return { previews, settings: { ...settings, showContinue } };
    });


export const getProfileCustomSearch = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(highlightedMediaSearchSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const profileService = await getContainer().then((c) => c.services.profile);
        return profileService.searchHighlightedMedia(currentUser.id, data.tab, data.query);
    });


export const postProfileCustomSettings = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(profileCustomizationSettingsSchema)
    .handler(async ({ data, context: { currentUser } }) => {
        const profileService = await getContainer().then((c) => c.services.profile);
        return profileService.saveProfileCustomSettings(currentUser.id, data);
    });


export const getDownloadListAsCSV = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .validator(downloadListAsCsvSchema)
    .handler(async ({ data: { selectedList }, context: { currentUser } }) => {
        const container = await getContainer();
        const mediaService = container.registries.mediaService.get(selectedList);
        return mediaService.downloadMediaListAsCSV(currentUser.id);
    });


export const postPasswordSettings = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(passwordSettingsSchema)
    .handler(async ({ data: { newPassword, currentPassword } }) => {
        try {
            await auth.api.changePassword({
                headers: getRequest().headers,
                body: { newPassword, currentPassword, revokeOtherSessions: true },
            });
        }
        catch (error) {
            if (!(error instanceof APIError) || error.body?.code !== "INVALID_PASSWORD") {
                throw error;
            }

            throw new ValidationError<PasswordSettingsForm>("currentPassword", "Current password incorrect");
        }
    });


export const getAccountSecurity = createServerFn({ method: "GET" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const accountService = await getContainer().then((c) => c.services.account);
        return accountService.getAccountSecurity(currentUser.id);
    });


export const postDeleteUserAccount = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .validator(deleteAccountSchema)
    .handler(async ({ data: { currentPassword, confirmation }, context: { currentUser } }) => {
        const accountService = await getContainer().then((c) => c.services.account);
        const { hasPassword, providers } = accountService.getAccountSecurity(currentUser.id);

        if (hasPassword || providers.length === 0) {
            if (!currentPassword) {
                throw new ValidationError<Pick<PasswordSettingsForm, "currentPassword">>("currentPassword", "Current password is required");
            }
            try {
                await auth.api.verifyPassword({
                    headers: getRequest().headers,
                    body: { password: currentPassword },
                });
            }
            catch (error) {
                if (!(error instanceof APIError) || error.body?.code !== "INVALID_PASSWORD") {
                    throw error;
                }

                throw new ValidationError<Pick<PasswordSettingsForm, "currentPassword">>("currentPassword", "Current password incorrect");
            }
        }

        if (!hasPassword && providers.length > 0 && confirmation !== "DELETE") {
            throw new ValidationError<DeleteAccountForm>("confirmation", 'Type DELETE to confirm account deletion.');
        }

        const result = accountService.deleteUserAccount({ userId: currentUser.id, type: "manual" });

        clearAdminCookie();

        return result;
    });


export const postUpdateFeatureFlag = createServerFn({ method: "POST" })
    .middleware([requiredAuthMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        const accountService = await getContainer().then((c) => c.services.account);
        return accountService.updateFeatureFlag(currentUser.id);
    });
