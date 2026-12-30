import {
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HIGHLIGHTED_MEDIA_TABS,
    type HighlightedMediaRef,
    type HighlightedMediaSettings,
    type HighlightedMediaTab,
    type HighlightedMediaTabConfig,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
    type ProfileCustomizationSettings,
} from "@/shared/schemas/user-settings.schema";


export {
    HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
    HIGHLIGHTED_MEDIA_TABS,
    PROFILE_MAX_HIGHLIGHTED_MEDIA,
};

export type {
    HighlightedMediaRef,
    HighlightedMediaSettings,
    HighlightedMediaTab,
    ProfileCustomizationSettings,
};

export type ProfileCustomKey = keyof ProfileCustomSettingsByKey;

export type ProfileCustomSettingsByKey = {
    showContinue: boolean;
    showMediaOfYear: boolean;
    pinnedAchievements: string[];
    highlightedMedia: HighlightedMediaSettings;
};


export const PROFILE_MAX_PINNED_ACHIEVEMENTS = 6;


export interface HighlightedMediaPreview extends HighlightedMediaRef {
    mediaName: string;
    mediaCover: string;
}


export interface HighlightedMediaResolvedItem extends HighlightedMediaPreview {
    releaseDate: string | null;
}


export type ResolvedHighlightedMediaTabConfig = Omit<HighlightedMediaTabConfig, "items"> & {
    items: HighlightedMediaResolvedItem[];
};
export type HighlightedMediaResolvedSettings = Record<HighlightedMediaTab, ResolvedHighlightedMediaTabConfig>;


export const createDefaultHighlightedMediaSettings = (): HighlightedMediaSettings => {
    return HIGHLIGHTED_MEDIA_TABS.reduce((acc, tab) => {
        acc[tab] = {
            items: [],
            mode: "random",
            title: HIGHLIGHTED_MEDIA_DEFAULT_TITLE,
        };
        return acc;
    }, {} as HighlightedMediaSettings);
};
