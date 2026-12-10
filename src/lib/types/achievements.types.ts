import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import type {ACHIEVEMENT_ICON_MAP} from "@/lib/client/components/achievements/achievement-icons";


export type AchievementBadgePattern = "rings" | "rays" | "dots";
export type AchievementRarityTier = "common" | "rare" | "ultra";
export type AchievementBadgeShape = "circle" | "hex" | "octagon" | "shield" | "diamond";
export type AchievementIconKey = keyof typeof ACHIEVEMENT_ICON_MAP;


export type AchievementMetadata = {
    label?: string;
} | null;


export const CLIENT_EVENT_ACHIEVEMENT_CODES = [
    "secret_privacy_policy",
    "secret_command_palette",
    "secret_night_owl",
    "secret_not_found",
    "secret_konami_code",
] as const;
export type ClientEventAchievementCode = (typeof CLIENT_EVENT_ACHIEVEMENT_CODES)[number];


export type Achievement = {
    id: number;
    name: string;
    target: number;
    secret: boolean;
    codeName: string;
    sortOrder: number;
    description: string;
    rarity: number | null;
    icon: AchievementIconKey;
    mediaType: MediaType | null;
    shape: AchievementBadgeShape;
    category: AchievementCategory;
    pattern: AchievementBadgePattern;
};


export type AchievementSeedData = Omit<Achievement, "id" | "rarity" | "secret"> & {
    secret?: boolean;
};


export type UnlockedAchievementToast = Omit<Achievement, "target" | "sortOrder" | "mediaType"> & {
    metadata: AchievementMetadata;
};


export type UserAchievementItem = Achievement & {
    count: number;
    progress: number;
    completed: boolean;
    completedAt: string | null;
    metadata: AchievementMetadata;
};


export type ProfileAchievementItem = Omit<Achievement, "target" | "sortOrder"> & {
    completedAt: string;
    metadata: AchievementMetadata;
};


export type ProfileAchievementsShowcase = {
    rareUnlocked: number;
    totalUnlocked: number;
    totalAvailable: number;
    mode: "pinned" | "rarest";
    items: ProfileAchievementItem[];
    perfectCategories: AchievementCategory[];
};
