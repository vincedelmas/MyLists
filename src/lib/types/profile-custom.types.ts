import {MediaType} from "@/lib/utils/enums";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";


type HighlightedMediaMode = "random" | "curated" | "disabled";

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


export interface HighlightedMediaRef {
    mediaId: number;
    mediaType: MediaType;
}


export interface HighlightedMediaResolvedItem extends HighlightedMediaRef {
    mediaName: string;
    mediaCover: string;
    releaseDate: string | null;
}


interface BaseHighlightedMediaTabConfig<T> {
    items: T[];
    title: string;
    mode: HighlightedMediaMode;
}


export type HighlightedMediaSearchItem = HighlightedMediaResolvedItem;
export type HighlightedMediaTabConfig = BaseHighlightedMediaTabConfig<HighlightedMediaRef>;
export type HighlightedMediaSettings = Record<HighlightedMediaTab, HighlightedMediaTabConfig>;
export type ResolvedHighlightedMediaTabConfig = BaseHighlightedMediaTabConfig<HighlightedMediaResolvedItem>;
export type HighlightedMediaResolvedSettings = Record<HighlightedMediaTab, ResolvedHighlightedMediaTabConfig>;
export type ProfileCustomizationSettings = HighlightedMediaSettings & { showContinue: boolean; showMediaOfYear: boolean };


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
