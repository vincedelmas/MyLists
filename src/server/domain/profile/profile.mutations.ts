import {and, eq, sql} from "drizzle-orm";
import * as profileReads from "@/server/domain/profile/profile.reads";
import type {MediaType} from "@/shared/utils/enums";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {profileCustom, user, userMediaSettings} from "@/server/database/schema";
import {type CacheManager, getCacheManager} from "@/server/core/cache/cache-manager";
import type {ProfileCustomizationSettings, ProfileCustomKey, ProfileCustomSettingsByKey} from "@/shared/types/profile-custom.types";


const VIEW_THROTTLE_MS = 5 * 60 * 1000;


const upsertProfileCustomSetting = <K extends ProfileCustomKey>(userId: number, key: K, value: ProfileCustomSettingsByKey[K]) => {
    getDbClient()
        .insert(profileCustom)
        .values({ userId, key, value })
        .onConflictDoUpdate({
            target: [profileCustom.userId, profileCustom.key],
            set: {
                value,
                updatedAt: sql`datetime('now')`,
            },
        })
        .run();
};


export const incrementProfileView = (viewerId: number, userId: number, cacheManager: CacheManager = getCacheManager()) => {
    return cacheManager.wrap(`profileView:${viewerId}:${userId}`, () => {
        getDbClient()
            .update(user)
            .set({ profileViews: sql`${user.profileViews} + 1` })
            .where(eq(user.id, userId))
            .run();
        return true;
    }, { ttl: VIEW_THROTTLE_MS });
};


export const incrementMediaTypeView = (viewerId: number, userId: number, mediaType: MediaType, cacheManager: CacheManager = getCacheManager()) => {
    return cacheManager.wrap(`mediaTypeView:${viewerId}:${userId}:${mediaType}`, () => {
        getDbClient()
            .update(userMediaSettings)
            .set({ views: sql`${userMediaSettings.views} + 1` })
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.mediaType, mediaType)))
            .run();
        return true;
    }, { ttl: VIEW_THROTTLE_MS });
};


export const savePinnedAchievements = (userId: number, pinnedCodeNames: string[]): string[] => {
    const deduped = [...new Set(pinnedCodeNames)];
    withTransaction(() => {
        upsertProfileCustomSetting(userId, "pinnedAchievements", deduped);
    });
    return deduped;
};


export const saveProfileCustomSettings = (userId: number, settings: ProfileCustomizationSettings) => {
    const normalizedSettings = profileReads.resolveHighlightedMediaDefaults(settings);

    return withTransaction(() => {
        upsertProfileCustomSetting(userId, "highlightedMedia", normalizedSettings);
        upsertProfileCustomSetting(userId, "showContinue", settings.showContinue);
        upsertProfileCustomSetting(userId, "showMediaOfYear", settings.showMediaOfYear);

        return {
            ...normalizedSettings,
            showContinue: settings.showContinue,
            showMediaOfYear: settings.showMediaOfYear,
        };
    });
};
