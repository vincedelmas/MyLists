import {alias} from "drizzle-orm/sqlite-core";
import {getDbClient} from "@/server/database/async-storage";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {ApiProviderType, MediaType, PrivacyType} from "@/shared/utils/enums";
import {and, asc, count, eq, gte, isNotNull, like, sql, sum} from "drizzle-orm";
import {ProviderSearchResult, ProviderSearchResults} from "@/shared/types/provider.types";
import {followers, profileCustom, user, userMediaSettings} from "@/server/database/schema";
import {
    createDefaultHighlightedMediaSettings,
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HighlightedMediaPreview,
    HighlightedMediaRef,
    HighlightedMediaResolvedItem,
    HighlightedMediaResolvedSettings,
    HighlightedMediaSettings,
    HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    ProfileCustomKey,
    ProfileCustomSettingsByKey,
} from "@/shared/types/profile-custom.types";


const getProfileCustomSetting = <K extends ProfileCustomKey>(userId: number, key: K) => {
    const settings = getDbClient()
        .select()
        .from(profileCustom)
        .where(and(eq(profileCustom.userId, userId), eq(profileCustom.key, key)))
        .get();

    return settings?.value as ProfileCustomSettingsByKey[K] | undefined;
};


export const resolveHighlightedMediaDefaults = (settings?: HighlightedMediaSettings): HighlightedMediaSettings => {
    const defaultSettings = createDefaultHighlightedMediaSettings();

    return Object.entries(defaultSettings).reduce((acc, [tab]) => {
        const typedTab = tab as HighlightedMediaTab;
        const userTab = settings?.[typedTab];

        acc[typedTab] = {
            mode: userTab?.mode || "random",
            title: userTab?.title.trim() || HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
            items: (userTab?.items || [])
                .filter((item: HighlightedMediaRef) => typedTab === "overview" || item.mediaType === typedTab)
                .slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA),
        };

        return acc;
    }, {} as HighlightedMediaSettings);
};


const resolveCuratedItems = (tab: HighlightedMediaTab, items: HighlightedMediaRef[], userId: number): HighlightedMediaResolvedItem[] => {
    if (items.length === 0) return [];

    const groupedByMediaType = items.reduce((acc, item) => {
        if (tab !== "overview" && item.mediaType !== tab) return acc;
        acc[item.mediaType] = acc[item.mediaType] || [];
        acc[item.mediaType].push(item.mediaId);
        return acc;
    }, {} as Record<string, number[]>);

    const lookupMap = new Map<string, Omit<HighlightedMediaResolvedItem, "mediaType">>();

    for (const [mediaType, mediaIds] of Object.entries(groupedByMediaType)) {
        const mediaDetails = getMediaModule(mediaType as MediaType).reads.getMediaDetailsByIds(mediaIds, userId);
        for (const md of mediaDetails) {
            lookupMap.set(`${mediaType}|${md.id}`, {
                mediaId: md.id,
                mediaName: md.name,
                releaseDate: md.releaseDate,
                mediaCover: md.customCover ?? md.imageCover,
            });
        }
    }

    return items
        .map((item) => {
            const mediaDetails = lookupMap.get(`${item.mediaType}|${item.mediaId}`);
            return mediaDetails ? { ...mediaDetails, mediaType: item.mediaType } : null;
        })
        .filter((item): item is HighlightedMediaResolvedItem => item !== null)
        .slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA);
};


const shuffle = <T>(items: T[]) => {
    const next = [...items];
    for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
    }
    return next;
};


export const getRandomPublicProfile = () => {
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
};


export const searchUsers = (query: string, page = 1, currentUserId?: number): ProviderSearchResults => {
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
};


export const getProfileImageFilenames = () => {
    return getDbClient()
        .select({ image: user.image })
        .from(user)
        .where(isNotNull(user.image))
        .all()
        .map(({ image }) => image?.split("/").pop() as string);
};


export const getBackgroundImageFilenames = () => {
    return getDbClient()
        .select({ backgroundImage: user.backgroundImage })
        .from(user)
        .where(isNotNull(user.backgroundImage))
        .all()
        .map(({ backgroundImage }) => backgroundImage.split("/").pop() as string);
};


export const getActiveMediaTypes = (userId: number) => {
    return getDbClient()
        .select({ mediaType: userMediaSettings.mediaType })
        .from(userMediaSettings)
        .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
        .all()
        .map((row) => row.mediaType);
};


export const getHighlightedMediaSettings = (userId: number) => {
    const savedSettings = getProfileCustomSetting(userId, "highlightedMedia");
    return resolveHighlightedMediaDefaults(savedSettings);
};


export const getContinueVisibility = (userId: number) => {
    return getProfileCustomSetting(userId, "showContinue") ?? true;
};


export const getMediaOfYearVisibility = (userId: number) => {
    return getProfileCustomSetting(userId, "showMediaOfYear") ?? true;
};


export const getPinnedAchievements = (userId: number): string[] => {
    const saved = getProfileCustomSetting(userId, "pinnedAchievements");
    return Array.isArray(saved) ? saved : [];
};


export const resolveCuratedMediaPreviews = (userId: number, settings: HighlightedMediaSettings): HighlightedMediaPreview[] => {
    const idsByType = new Map<MediaType, Set<number>>();

    for (const tabConfig of Object.values(settings)) {
        for (const item of tabConfig.items) {
            const ids = idsByType.get(item.mediaType) ?? new Set<number>();
            ids.add(item.mediaId);
            idsByType.set(item.mediaType, ids);
        }
    }

    const previews: HighlightedMediaPreview[] = [];

    for (const [mediaType, ids] of idsByType) {
        const mediaDetails = getMediaModule(mediaType).reads.getMediaDetailsByIds([...ids], userId);
        for (const md of mediaDetails) {
            previews.push({
                mediaType,
                mediaId: md.id,
                mediaName: md.name,
                mediaCover: md.customCover ?? md.imageCover,
            });
        }
    }

    return previews;
};


export const resolveHighlightedMedia = (userId: number) => {
    const mediaTypes = Object.values(MediaType);
    const settings = getHighlightedMediaSettings(userId);
    const overviewPool: HighlightedMediaResolvedItem[] = [];

    const activeMediaTypes = new Set(getActiveMediaTypes(userId));
    const resolvedTabs: Partial<HighlightedMediaResolvedSettings> = {};

    const randomLimit = settings.overview.mode === "random"
        ? 3 * PROFILE_MAX_HIGHLIGHTED_MEDIA
        : PROFILE_MAX_HIGHLIGHTED_MEDIA;

    for (const mediaType of mediaTypes) {
        const tabConfig = settings[mediaType];
        let tabItems: HighlightedMediaResolvedItem[] = [];
        let poolItems: HighlightedMediaResolvedItem[] = [];

        if (!activeMediaTypes.has(mediaType)) {
            resolvedTabs[mediaType] = { ...tabConfig, items: [] };
            continue;
        }

        if (tabConfig.mode === "curated") {
            tabItems = resolveCuratedItems(mediaType, tabConfig.items, userId);
            poolItems = tabItems;
        }
        else {
            const needsRandomForTab = (tabConfig.mode === "random");
            const needsRandomForOverview = (tabConfig.mode === "disabled" && settings.overview.mode === "random");

            if (needsRandomForTab || needsRandomForOverview) {
                const favorites = getMediaModule(mediaType).reads.getUserFavorites(userId, randomLimit);
                const mapFavorites: HighlightedMediaResolvedItem[] = favorites.map((fav) => ({
                    mediaType,
                    mediaId: fav.mediaId,
                    mediaName: fav.mediaName,
                    releaseDate: fav.releaseDate,
                    mediaCover: fav.customCover ?? fav.mediaCover,
                }));

                poolItems = mapFavorites;
                if (needsRandomForTab) tabItems = shuffle(mapFavorites).slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA);
            }
        }

        overviewPool.push(...poolItems);
        resolvedTabs[mediaType] = { ...tabConfig, items: tabItems };
    }

    const overviewConfig = settings.overview;
    let overviewItems: HighlightedMediaResolvedItem[] = [];

    if (overviewConfig.mode === "random") {
        overviewItems = shuffle(overviewPool).slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA);
    }
    else if (overviewConfig.mode === "curated") {
        const activeItems = overviewConfig.items.filter((item) => activeMediaTypes.has(item.mediaType));
        overviewItems = resolveCuratedItems("overview", activeItems, userId);
    }

    return {
        overview: {
            ...overviewConfig,
            items: overviewItems,
        },
        ...resolvedTabs,
    } as HighlightedMediaResolvedSettings;
};


export const searchHighlightedMedia = (userId: number, tab: HighlightedMediaTab, query: string, activeOnly = false): HighlightedMediaResolvedItem[] => {
    const activeTypes = activeOnly ? getActiveMediaTypes(userId) : null;
    const targetMediaTypes = tab === "overview"
        ? (activeTypes ?? Object.values(MediaType))
        : (!activeTypes || activeTypes.includes(tab) ? [tab] : []);

    if (targetMediaTypes.length === 0) return [];

    const perTypeLimit = tab === "overview" ? Math.max(4, Math.ceil(12 / targetMediaTypes.length)) : 10;

    const results = targetMediaTypes.map((mediaType) => {
        const mediaDetails = getMediaModule(mediaType).reads.searchUserListByName(userId, query, perTypeLimit);

        return mediaDetails.map((media) => ({
            mediaType,
            mediaId: media.mediaId,
            mediaName: media.mediaName,
            releaseDate: media.releaseDate,
            mediaCover: media.customCover ?? media.mediaCover,
        }));
    });

    return results.flat().sort((a, b) => a.mediaName.localeCompare(b.mediaName)).slice(0, 12);
};
