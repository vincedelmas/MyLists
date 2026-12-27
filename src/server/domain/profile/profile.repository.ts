import {alias} from "drizzle-orm/sqlite-core";
import {getDbClient} from "@/server/database/async-storage";
import {ApiProviderType, MediaType, PrivacyType} from "@/shared/utils/enums";
import {and, asc, count, eq, gte, isNotNull, like, sql, sum} from "drizzle-orm";
import {ProviderSearchResult, ProviderSearchResults} from "@/shared/types/provider.types";
import {ProfileCustomKey, ProfileCustomSettingsByKey} from "@/shared/types/profile-custom.types";
import {followers, profileCustom, user, userMediaSettings} from "@/server/database/schema";


export class ProfileRepository {
    static getRandomPublicProfile() {
        const randomPublicProfile = getDbClient()
            .select({ name: user.name })
            .from(user)
            .innerJoin(userMediaSettings, eq(userMediaSettings.userId, user.id))
            .where(and(
                eq(user.emailVerified, true),
                eq(user.privacy, PrivacyType.PUBLIC),
                eq(userMediaSettings.active, true),
            ))
            .groupBy(user.id, user.name)
            .having(gte(sum(userMediaSettings.timeSpent), 5000))
            .orderBy(sql`random()`)
            .get();

        return randomPublicProfile ?? null;
    }

    static incrementMediaTypeView(userId: number, mediaType: MediaType) {
        getDbClient()
            .update(userMediaSettings)
            .set({ views: sql`${userMediaSettings.views} + 1` })
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.mediaType, mediaType)))
            .run();
    }

    static incrementProfileView(userId: number) {
        getDbClient()
            .update(user)
            .set({ profileViews: sql`${user.profileViews} + 1` })
            .where(eq(user.id, userId))
            .run();
    }

    static searchUsers(query: string, page = 1, currentUserId?: number): ProviderSearchResults {
        const currentUserFollows = alias(followers, "search_current_user_follows");

        const usersCount = getDbClient()
            .select({ count: count() })
            .from(user)
            .where(like(user.name, `%${query}%`))
            .get()?.count ?? 0;

        const dbUsers = getDbClient()
            .select({
                id: user.id,
                name: user.name,
                image: user.image,
                date: user.createdAt,
                privacy: user.privacy,
                followStatus: currentUserFollows.status,
            })
            .from(user)
            .leftJoin(currentUserFollows, and(
                eq(currentUserFollows.followedId, user.id),
                eq(currentUserFollows.followerId, currentUserId ?? -1),
            ))
            .where(like(user.name, `%${query}%`))
            .orderBy(asc(user.name))
            .limit(20)
            .offset((page - 1) * 20)
            .all();

        const users = dbUsers.map((profile) => ({
            ...profile,
            itemType: ApiProviderType.USERS,
        }) as ProviderSearchResult);

        return { data: users, hasNextPage: usersCount > page * 20 };
    }

    static getProfileImageFilenames() {
        return getDbClient()
            .select({ image: user.image })
            .from(user)
            .where(isNotNull(user.image))
            .all();
    }

    static getBackgroundImageFilenames() {
        return getDbClient()
            .select({ backgroundImage: user.backgroundImage })
            .from(user)
            .where(isNotNull(user.backgroundImage))
            .all();
    }

    static getActiveMediaTypes(userId: number) {
        return getDbClient()
            .select({ mediaType: userMediaSettings.mediaType })
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
            .all()
            .map((row) => row.mediaType);
    }

    static getProfileCustomSetting<K extends ProfileCustomKey>(userId: number, key: K) {
        const settings = getDbClient()
            .select()
            .from(profileCustom)
            .where(and(eq(profileCustom.userId, userId), eq(profileCustom.key, key)))
            .get();

        return settings?.value as ProfileCustomSettingsByKey[K] | undefined;
    }

    static upsertProfileCustomSetting<K extends ProfileCustomKey>(userId: number, key: K, value: ProfileCustomSettingsByKey[K]) {
        getDbClient()
            .insert(profileCustom)
            .values({ userId, key, value })
            .onConflictDoUpdate({
                target: [profileCustom.userId, profileCustom.key],
                set: {
                    value,
                    updatedAt: sql`datetime('now')`,
                },
            }).run();
    }
}
