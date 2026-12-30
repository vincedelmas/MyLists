import {AchievementCategory, MediaType} from "@/shared/utils/enums";
import type {AchievementSeedData} from "@/shared/types/achievements.types";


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


type AchievementEntryDefinition = Omit<AchievementSeedData, "codeName" | "category" | "mediaType" | "sortOrder">;
type DefaultableEntryKey = "shape" | "pattern" | "secret" | "target";
type AchievementEntryDefaults = Partial<Pick<AchievementEntryDefinition, DefaultableEntryKey>>;

type AchievementEntryBehavior = {
    mediaTypes?: readonly MediaType[];
    calculate?: AchievementCalculation;
    triggers?: readonly AchievementTrigger[];
};

type AchievementEntry = AchievementEntryDefinition & AchievementEntryBehavior;

type CatalogEntryInput<TDefaults extends AchievementEntryDefaults> =
    Omit<AchievementEntryDefinition, keyof TDefaults>
    & Partial<Pick<AchievementEntryDefinition, keyof TDefaults & DefaultableEntryKey>>
    & AchievementEntryBehavior;


type AchievementCatalogOptions<
    TCategory extends AchievementCategory,
    TDefaults extends AchievementEntryDefaults,
    TEntries extends Record<string, CatalogEntryInput<TDefaults>>,
> = {
    entries: TEntries;
    category: TCategory;
    defaults?: TDefaults;
    mediaType: MediaType | null;
};


export const defineAchievementCatalog = <
    TCategory extends AchievementCategory,
    TDefaults extends AchievementEntryDefaults = Record<never, never>,
    TEntries extends Record<string, CatalogEntryInput<TDefaults>> = Record<string, CatalogEntryInput<TDefaults>>,
>({ category, mediaType, defaults, entries }: AchievementCatalogOptions<TCategory, TDefaults, TEntries>) => {
    const definitions: AchievementSeedData[] = Object.entries(entries).map(([codeName, entry], index) => {
        const { calculate: _calculate, triggers: _triggers, mediaTypes: _mediaTypes, ...definition } = {
            ...defaults,
            ...entry,
        } as AchievementEntry;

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
