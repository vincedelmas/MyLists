import {MediaType} from "@/shared/utils/enums";
import type {CacheManager} from "@/server/core/cache/cache-manager";
import {withTransaction} from "@/server/database/async-storage";
import {MediaServiceRegistry} from "@/server/domain/media/media.registries";
import {ProfileRepository} from "@/server/domain/profile/profile.repository";
import {
    createDefaultHighlightedMediaSettings,
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HighlightedMediaRef,
    HighlightedMediaResolvedItem,
    HighlightedMediaResolvedSettings,
    HighlightedMediaSettings,
    HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    ProfileCustomizationSettings,
} from "@/shared/types/profile-custom.types";


const VIEW_THROTTLE_MS = 5 * 60 * 1000;


export class ProfileService {
    constructor(
        private repository: typeof ProfileRepository,
        private mediaServiceRegistry: MediaServiceRegistry,
    ) {
    }

    getRandomPublicProfile() {
        return this.repository.getRandomPublicProfile();
    }

    incrementProfileView(cacheManager: CacheManager, viewerId: number, userId: number) {
        return cacheManager.wrap(`profileView:${viewerId}:${userId}`, () => {
            this.repository.incrementProfileView(userId);
            return true;
        }, { ttl: VIEW_THROTTLE_MS });
    }

    incrementMediaTypeView(cacheManager: CacheManager, viewerId: number, userId: number, mediaType: MediaType) {
        return cacheManager.wrap(`mediaTypeView:${viewerId}:${userId}:${mediaType}`, () => {
            this.repository.incrementMediaTypeView(userId, mediaType);
            return true;
        }, { ttl: VIEW_THROTTLE_MS });
    }

    searchUsers(query: string, page = 1, currentUserId?: number) {
        return this.repository.searchUsers(query, page, currentUserId);
    }

    getProfileImageFilenames() {
        const results = this.repository.getProfileImageFilenames();
        return results.map(({ image }) => image?.split("/").pop() as string);
    }

    getBackgroundImageFilenames() {
        const results = this.repository.getBackgroundImageFilenames();
        return results.map(({ backgroundImage }) => backgroundImage.split("/").pop() as string);
    }

    getHighlightedMediaSettings(userId: number) {
        const savedSettings = this.repository.getProfileCustomSetting(userId, "highlightedMedia");
        return this._resolveSettingsDefaults(savedSettings);
    }

    getContinueVisibility(userId: number) {
        return this.repository.getProfileCustomSetting(userId, "showContinue") ?? true;
    }

    getMediaOfYearVisibility(userId: number) {
        return this.repository.getProfileCustomSetting(userId, "showMediaOfYear") ?? true;
    }

    getPinnedAchievements(userId: number): string[] {
        const saved = this.repository.getProfileCustomSetting(userId, "pinnedAchievements");
        return Array.isArray(saved) ? saved : [];
    }

    savePinnedAchievements(userId: number, pinnedCodeNames: string[]): string[] {
        const deduped = [...new Set(pinnedCodeNames)];
        withTransaction(() => {
            this.repository.upsertProfileCustomSetting(userId, "pinnedAchievements", deduped);
        });
        return deduped;
    }

    saveProfileCustomSettings(userId: number, settings: ProfileCustomizationSettings) {
        const normalizedSettings = this._resolveSettingsDefaults(settings);

        return withTransaction(() => {
            this.repository.upsertProfileCustomSetting(userId, "highlightedMedia", normalizedSettings);
            this.repository.upsertProfileCustomSetting(userId, "showContinue", settings.showContinue);
            this.repository.upsertProfileCustomSetting(userId, "showMediaOfYear", settings.showMediaOfYear);

            return {
                ...normalizedSettings,
                showContinue: settings.showContinue,
                showMediaOfYear: settings.showMediaOfYear,
            };
        });
    }

    resolveHighlightedMedia(userId: number) {
        const settings = this.getHighlightedMediaSettings(userId);

        const mediaTypes = Object.values(MediaType);
        const activeMediaTypes = new Set(this.repository.getActiveMediaTypes(userId));
        const overviewPool: HighlightedMediaResolvedItem[] = [];
        const resolvedTabs: Partial<HighlightedMediaResolvedSettings> = {};

        // Resolve specific tabs while building overview pool
        for (const mediaType of mediaTypes) {
            const tabConfig = settings[mediaType];
            let tabItems: HighlightedMediaResolvedItem[] = [];
            let poolItems: HighlightedMediaResolvedItem[] = [];

            if (!activeMediaTypes.has(mediaType)) {
                resolvedTabs[mediaType] = { ...tabConfig, items: [] };
                continue;
            }

            if (tabConfig.mode === "curated") {
                tabItems = this._resolveCuratedItems(mediaType, tabConfig.items, userId);
                poolItems = tabItems;
            }
            else {
                const needsRandomForTab = (tabConfig.mode === "random");
                const needsRandomForOverview = (tabConfig.mode === "disabled" && settings.overview.mode === "random");

                if (needsRandomForTab || needsRandomForOverview) {
                    const mediaService = this.mediaServiceRegistry.get(mediaType);
                    const favorites = mediaService.getUserFavorites(userId, 3 * PROFILE_MAX_HIGHLIGHTED_MEDIA);
                    const mapFavorites = favorites.map((fav) => ({
                        ...fav,
                        mediaType,
                        mediaCover: fav.customCover ?? fav.mediaCover,
                    }));

                    poolItems = mapFavorites;
                    if (needsRandomForTab) tabItems = mapFavorites;
                }
            }

            overviewPool.push(...poolItems);
            resolvedTabs[mediaType] = { ...tabConfig, items: tabItems };
        }

        // Resolve Overview tab
        const overviewConfig = settings.overview;
        let overviewItems: HighlightedMediaResolvedItem[] = [];

        if (overviewConfig.mode === "random") {
            overviewItems = this._shuffle(overviewPool).slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA);
        }
        else if (overviewConfig.mode === "curated") {
            const activeItems = overviewConfig.items.filter((item) => activeMediaTypes.has(item.mediaType));
            overviewItems = this._resolveCuratedItems("overview", activeItems, userId);
        }

        return {
            overview: {
                ...overviewConfig,
                items: overviewItems,
            },
            ...resolvedTabs,
        } as HighlightedMediaResolvedSettings;
    }

    searchHighlightedMedia(userId: number, tab: HighlightedMediaTab, query: string, activeOnly = false): HighlightedMediaResolvedItem[] {
        const activeTypes = activeOnly ? this.repository.getActiveMediaTypes(userId) : null;
        const targetMediaTypes = tab === "overview"
            ? (activeTypes ?? Object.values(MediaType))
            : (!activeTypes || activeTypes.includes(tab) ? [tab] : []);

        if (targetMediaTypes.length === 0) return [];

        const perTypeLimit = tab === "overview" ? Math.max(4, Math.ceil(12 / targetMediaTypes.length)) : 10;

        const results = targetMediaTypes.map((mediaType) => {
            const mediaService = this.mediaServiceRegistry.get(mediaType);
            const mediaDetails = mediaService.searchUserListByName(userId, query, perTypeLimit);

            return mediaDetails.map((media) => ({
                ...media,
                mediaType,
                mediaCover: media.customCover ?? media.mediaCover,
            }));
        });

        return results.flat().sort((a, b) => a.mediaName.localeCompare(b.mediaName)).slice(0, 12);
    }

    private _resolveSettingsDefaults(settings?: HighlightedMediaSettings): HighlightedMediaSettings {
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
    }

    private _resolveCuratedItems(tab: HighlightedMediaTab, items: HighlightedMediaRef[], userId: number): HighlightedMediaResolvedItem[] {
        if (items.length === 0) return [];

        const groupedByMediaType = items.reduce((acc, item) => {
            if (tab !== "overview" && item.mediaType !== tab) return acc;
            acc[item.mediaType] = acc[item.mediaType] || [];
            acc[item.mediaType].push(item.mediaId);
            return acc;
        }, {} as Record<string, number[]>);

        const lookupMap = new Map<string, Omit<HighlightedMediaResolvedItem, "mediaType">>();

        for (const [mediaType, mediaIds] of Object.entries(groupedByMediaType)) {
            const mediaService = this.mediaServiceRegistry.get(mediaType as MediaType);
            const mediaDetails = mediaService.getMediaDetailsByIds(mediaIds, userId);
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
    }

    private _shuffle<T>(items: T[]) {
        const next = [...items];
        for (let i = next.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [next[i], next[j]] = [next[j], next[i]];
        }
        return next;
    }
}
