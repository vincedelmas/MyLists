import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import type {AchievementSeedData} from "@/lib/types/achievements.types";


export type AchievementCalculation = (userId?: number, scope?: AchievementEvaluationScope) => AchievementCalculationRow[];

export type AchievementCalculationRow = {
    value: number;
    userId: number;
    monotonic?: boolean;
    label?: string | null;
};

export type AchievementEvaluationScope = {
    mediaId?: number;
    loggedAt?: string;
    mediaType?: MediaType;
    memo?: Map<unknown, unknown>;
    excludeUserIds?: ReadonlySet<number>;
    activeMediaTypes?: readonly MediaType[];
};

export type AchievementTrigger =
    | "completed"
    | "planned"
    | "active-status"
    | "dropped"
    | "rating"
    | "comment"
    | "favorite"
    | "redo"
    | "progress"
    | "platform"
    | "game-achievements"
    | "book-details"
    | "custom-cover"
    | "monthly-activity"
    | "moviedle"
    | "wcf-score"
    | "wcf-photo-finish"
    | "wcf-run-end"
    | "collection"
    | "collection-like-received"
    | "collection-like-given"
    | "dynamic-list"
    | "tag"
    | "follow"
    | "feature-vote";


type AchievementEntry = Omit<AchievementSeedData, "codeName" | "category" | "mediaType" | "sortOrder"> & {
    mediaTypes?: readonly MediaType[];
    calculate?: AchievementCalculation;
    triggers?: readonly AchievementTrigger[];
};


type AchievementCatalogOptions<TCategory extends AchievementCategory, TEntries extends Record<string, AchievementEntry>> = {
    entries: TEntries;
    category: TCategory;
    mediaType: MediaType | null;
};


export const defineAchievementCatalog = <
    TCategory extends AchievementCategory,
    TEntries extends Record<string, AchievementEntry>,
>({ category, mediaType, entries }: AchievementCatalogOptions<TCategory, TEntries>) => {
    const definitions: AchievementSeedData[] = Object.entries(entries).map(([codeName, entry], index) => {
        const { calculate: _calculate, triggers: _triggers, mediaTypes: _mediaTypes, ...definition } = entry;

        return {
            ...definition,
            codeName,
            category,
            mediaType,
            sortOrder: index + 1,
            secret: definition.secret ?? false,
        };
    });

    let matchesAnyTrigger = false;
    const triggers = new Set<AchievementTrigger>();

    for (const entry of Object.values(entries)) {
        if (!entry.calculate) continue;
        if (!entry.triggers || entry.triggers.length === 0) {
            matchesAnyTrigger = true;
            continue;
        }

        for (const trigger of entry.triggers) {
            triggers.add(trigger);
        }
    }

    return {
        category,
        mediaType,
        definitions,
        matchesAnyTrigger,
        triggers: triggers as ReadonlySet<AchievementTrigger>,
        getCalculator(codeName: string): AchievementCalculation | null {
            const entry = entries[codeName];
            if (!entry) throw new Error(`Invalid achievement codeName: ${codeName}`);
            return entry.calculate ?? null;
        },
        matchesTriggers(codeName: string, activeTriggers?: readonly AchievementTrigger[], activeMediaType?: MediaType): boolean {
            const entry = entries[codeName];
            if (!entry) return false;

            if (activeMediaType && entry.mediaTypes && entry.mediaTypes.length > 0 && !entry.mediaTypes.includes(activeMediaType)) {
                return false;
            }

            if (activeTriggers === undefined) return true;
            if (activeTriggers.length === 0) return false;
            if (!entry.triggers || entry.triggers.length === 0) return true;

            return entry.triggers.some((trigger) => activeTriggers.includes(trigger));
        },
    };
};


export type AchievementCatalog = ReturnType<typeof defineAchievementCatalog>;
