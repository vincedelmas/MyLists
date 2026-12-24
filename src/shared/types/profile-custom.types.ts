import {MediaType} from "@/shared/utils/enums";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import type {
    HighlightedMediaRef,
    HighlightedMediaSettings,
    HighlightedMediaTabConfig,
    ProfileCustomizationSettings,
} from "@/shared/schemas/user-settings.schema";


export type {
    HighlightedMediaRef,
    HighlightedMediaSettings,
    ProfileCustomizationSettings,
};

export type HighlightedMediaTab = "overview" | MediaType;
export type ProfileCustomKey = keyof ProfileCustomSettingsByKey;


export type ProfileCustomSettingsByKey = {
    showContinue: boolean;
    showMediaOfYear: boolean;
    pinnedAchievements: string[];
    highlightedMedia: HighlightedMediaSettings;
};


export const PROFILE_MAX_HIGHLIGHTED_MEDIA = 6;
export const PROFILE_MAX_PINNED_ACHIEVEMENTS = 6;

export const HIGHLIGHTED_MEDIA_DEFAULT_TITLE = "Highlighted Media";

export const HIGHLIGHTED_MEDIA_TABS = ["overview", ...ALL_MEDIA_TYPES] as const;


export interface HighlightedMediaResolvedItem extends HighlightedMediaRef {
    mediaName: string;
    mediaCover: string;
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
