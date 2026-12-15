import {MediaType} from "@/lib/utils/enums";
import type {CacheManager} from "@/lib/server/core/cache-manager";
import {withTransaction} from "@/lib/server/database/async-storage";
import {MediaServiceRegistry} from "@/lib/server/domain/media/media.registries";
import {ProfileRepository} from "@/lib/server/domain/profile/profile.repository";
import {
    createDefaultHighlightedMediaSettings,
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HighlightedMediaRef,
    HighlightedMediaResolvedItem,
    HighlightedMediaResolvedSettings,
    HighlightedMediaSearchItem,
    HighlightedMediaSettings,
    HighlightedMediaTab,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    ProfileCustomizationSettings,
} from "@/lib/types/profile-custom.types";


const VIEW_THROTTLE_MS = 5 * 60 * 1000;


export class ProfileService {
    constructor(
        private repository: typeof ProfileRepository,
        private mediaServiceRegistry: MediaServiceRegistry,
    ) {
    }

    async getRandomPublicProfile() {
        return this.repository.getRandomPublicProfile();
    }

    async incrementProfileView(cacheManager: CacheManager, viewerId: number, userId: number) {
        return cacheManager.wrap(`profileView:${viewerId}:${userId}`, async () => {
            await this.repository.incrementProfileView(userId);
            return true;
        }, { ttl: VIEW_THROTTLE_MS });
    }

    async incrementMediaTypeView(cacheManager: CacheManager, viewerId: number, userId: number, mediaType: MediaType) {
        return cacheManager.wrap(`mediaTypeView:${viewerId}:${userId}:${mediaType}`, async () => {
            await this.repository.incrementMediaTypeView(userId, mediaType);
            return true;
        }, { ttl: VIEW_THROTTLE_MS });
    }

    async searchUsers(query: string, page = 1, currentUserId?: number) {
        return this.repository.searchUsers(query, page, currentUserId);
    }

    async getProfileImageFilenames() {
        const results = await this.repository.getProfileImageFilenames();
        return results.map(({ image }) => image?.split("/").pop() as string);
    }

    async getBackgroundImageFilenames() {
        const results = await this.repository.getBackgroundImageFilenames();
        return results.map(({ backgroundImage }) => backgroundImage.split("/").pop() as string);
    }

    async getHighlightedMediaSettings(userId: number) {
        const savedSettings = await this.repository.getProfileCustomSetting(userId, "highlightedMedia");
        return this._resolveSettingsDefaults(savedSettings);
    }

    async getContinueVisibility(userId: number) {
        return await this.repository.getProfileCustomSetting(userId, "showContinue") ?? true;
    }

    async getMediaOfYearVisibility(userId: number) {
        return await this.repository.getProfileCustomSetting(userId, "showMediaOfYear") ?? true;
    }

    async getPinnedAchievements(userId: number): Promise<string[]> {
        const saved = await this.repository.getProfileCustomSetting(userId, "pinnedAchievements");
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

    async resolveHighlightedMedia(userId: number) {
        const settings = await this.getHighlightedMediaSettings(userId);

        const mediaTypes = Object.values(MediaType);
        const activeMediaTypes = new Set(await this.repository.getActiveMediaTypes(userId));
        const overviewPool: HighlightedMediaResolvedItem[] = [];
        const resolvedTabs: Partial<HighlightedMediaResolvedSettings> = {};

        // Resolve specific tabs while building overview pool
        await Promise.all(mediaTypes.map(async (mediaType) => {
            const tabConfig = settings[mediaType];
            let tabItems: HighlightedMediaResolvedItem[] = [];
            let poolItems: HighlightedMediaResolvedItem[] = [];

            if (!activeMediaTypes.has(mediaType)) {
                resolvedTabs[mediaType] = { ...tabConfig, items: [] };
                return;
            }

            if (tabConfig.mode === "curated") {
                tabItems = await this._resolveCuratedItems(mediaType, tabConfig.items, userId);
                poolItems = tabItems;
            }
            else {
                const needsRandomForTab = (tabConfig.mode === "random");
                const needsRandomForOverview = (tabConfig.mode === "disabled" && settings.overview.mode === "random");

                if (needsRandomForTab || needsRandomForOverview) {
                    const mediaService = this.mediaServiceRegistry.get(mediaType);
                    const favorites = await mediaService.getUserFavorites(userId, 3 * PROFILE_MAX_HIGHLIGHTED_MEDIA);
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
        }));

        // Resolve Overview tab
        const overviewConfig = settings.overview;
        let overviewItems: HighlightedMediaResolvedItem[] = [];

        if (overviewConfig.mode === "random") {
            overviewItems = this._shuffle(overviewPool).slice(0, PROFILE_MAX_HIGHLIGHTED_MEDIA);
        }
        else if (overviewConfig.mode === "curated") {
            const activeItems = overviewConfig.items.filter((item) => activeMediaTypes.has(item.mediaType));
            overviewItems = await this._resolveCuratedItems("overview", activeItems, userId);
        }

        return {
            overview: {
                ...overviewConfig,
                items: overviewItems,
            },
            ...resolvedTabs,
        } as HighlightedMediaResolvedSettings;
    }

    async searchHighlightedMedia(userId: number, tab: HighlightedMediaTab, query: string, activeOnly = false): Promise<HighlightedMediaSearchItem[]> {
        const activeTypes = activeOnly ? await this.repository.getActiveMediaTypes(userId) : null;
        const targetMediaTypes = tab === "overview"
            ? (activeTypes ?? Object.values(MediaType))
            : (!activeTypes || activeTypes.includes(tab) ? [tab] : []);

        if (targetMediaTypes.length === 0) return [];

        const perTypeLimit = tab === "overview" ? Math.max(4, Math.ceil(12 / targetMediaTypes.length)) : 10;

        const results = await Promise.all(targetMediaTypes.map(async (mediaType) => {
            const mediaService = this.mediaServiceRegistry.get(mediaType);
            const mediaDetails = await mediaService.searchUserListByName(userId, query, perTypeLimit);

            return mediaDetails.map((media) => ({
                ...media,
                mediaType,
                mediaCover: media.customCover ?? media.mediaCover,
            }));
        }));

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

    private async _resolveCuratedItems(tab: HighlightedMediaTab, items: HighlightedMediaRef[], userId: number): Promise<HighlightedMediaResolvedItem[]> {
        if (items.length === 0) return [];

        const groupedByMediaType = items.reduce((acc, item) => {
            if (tab !== "overview" && item.mediaType !== tab) return acc;
            acc[item.mediaType] = acc[item.mediaType] || [];
            acc[item.mediaType].push(item.mediaId);
            return acc;
        }, {} as Record<string, number[]>);

        const lookupMap = new Map<string, Omit<HighlightedMediaResolvedItem, "mediaType">>();

        await Promise.all(Object.entries(groupedByMediaType).map(async ([mediaType, mediaIds]) => {
            const mediaService = this.mediaServiceRegistry.get(mediaType as MediaType);
            const mediaDetails = await mediaService.getMediaDetailsByIds(mediaIds, userId);
            for (const md of mediaDetails) {
                lookupMap.set(`${mediaType}|${md.id}`, {
                    mediaId: md.id,
                    mediaName: md.name,
                    releaseDate: md.releaseDate,
                    mediaCover: md.customCover ?? md.imageCover,
                });
            }
        }));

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
