import {lazy} from "@/server/core/lazy";
import {logger} from "@/server/core/logger";
import {withTransaction} from "@/server/database/async-storage";
import {getUserStatsCacheKey} from "@/server/core/cache/cache-keys";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {isMediaAchievementCategory} from "@/shared/utils/achievements";
import * as achievementReads from "@/server/domain/achievements/achievements.reads";
import {type CacheManager, getCacheManager} from "@/server/core/cache/cache-manager";
import {AchievementCategory, MediaType, Status, UpdateType} from "@/shared/utils/enums";
import * as achievementMutations from "@/server/domain/achievements/achievements.mutations";
import type {Achievement, AchievementMetadata, UnlockedAchievementToast} from "@/shared/types/achievements.types";
import {createAppAchievementCatalogs, WCF_PHOTO_FINISH_MAX_DAYS} from "@/server/domain/achievements/app-achievements.catalog";
import type {
    AchievementCalculation,
    AchievementCalculationRow,
    AchievementCatalog,
    AchievementEvaluationScope,
    AchievementTrigger,
} from "@/server/domain/achievements/achievement-catalog";


type AchievementEvent =
    | { type: "media-added"; mediaType: MediaType; mediaId: number; status?: Status }
    | { type: "media-continued"; mediaType: MediaType; mediaId: number; completed: boolean }
    | { type: "wcf-round"; correct: boolean; runEnded: boolean; dateDifferenceDays: number }
    | { type: "media-settings-changed"; enabledMediaTypes: readonly MediaType[]; disabledMediaTypes: readonly MediaType[] }
    | {
        status?: Status;
        mediaId?: number;
        loggedAt?: string;
        mediaType: MediaType;
        type: "media-updated";
        updateType: UpdateType;
        statusChanged?: boolean;
    };


const getCatalogIndex = lazy(() => {
    const wildcardCategories = new Set<AchievementCategory>();
    const catalogsByCategory = new Map<AchievementCategory, AchievementCatalog>();
    const categoriesByTrigger = new Map<AchievementTrigger, Set<AchievementCategory>>();

    const registerCatalog = (catalog: AchievementCatalog) => {
        catalogsByCategory.set(catalog.category, catalog);

        if (catalog.matchesAnyTrigger) {
            wildcardCategories.add(catalog.category);
        }

        for (const trigger of catalog.triggers) {
            let categories = categoriesByTrigger.get(trigger);
            if (!categories) {
                categories = new Set<AchievementCategory>();
                categoriesByTrigger.set(trigger, categories);
            }
            categories.add(catalog.category);
        }
    };

    for (const mediaType of Object.values(MediaType)) {
        registerCatalog(getMediaModule(mediaType).achievements);
    }

    for (const catalog of createAppAchievementCatalogs()) {
        registerCatalog(catalog);
    }

    return { wildcardCategories, catalogsByCategory, categoriesByTrigger };
});


const invalidateOverviewStatsCache = async (userId: number, cacheManager: Pick<CacheManager, "del"> = getCacheManager()) => {
    try {
        await cacheManager.del(getUserStatsCacheKey(userId, "overview"));
    }
    catch (err) {
        logger.warn({ err, userId }, "Failed to invalidate user overview stats cache");
    }
};


const getTriggersForStatus = (status?: Status, mediaType?: MediaType): AchievementTrigger[] => {
    const isTv = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;

    if (status === Status.COMPLETED) return isTv ? ["completed", "active-status", "progress"] : ["completed", "active-status"];
    if (status === Status.PLANNED) return ["planned"];
    if (status === Status.DROPPED) return ["dropped"];
    if (status === Status.RANDOM) return [];

    return isTv ? ["active-status", "progress"] : ["active-status"];
};


const getTriggersForMediaUpdate = (updateType: UpdateType, status?: Status, mediaType?: MediaType, statusChanged?: boolean): AchievementTrigger[] => {
    switch (updateType) {
        case UpdateType.RATING:
            return ["rating"];
        case UpdateType.COMMENT:
            return ["comment"];
        case UpdateType.FAVORITE:
            return ["favorite"];
        case UpdateType.REDO:
            return ["redo"];
        case UpdateType.PLATFORM:
            return ["platform"];
        case UpdateType.ACHIEVEMENTS:
            return ["game-achievements"];
        case UpdateType.STATUS:
            return getTriggersForStatus(status, mediaType);
        case UpdateType.PLAYTIME:
            return ["progress"];
        case UpdateType.TV:
        case UpdateType.PAGE:
        case UpdateType.CHAPTER:
            if (status === Status.COMPLETED && statusChanged !== false) return ["progress", "completed", "active-status"];
            return ["progress"];
    }
};


// --- Seeding & Batch Calculation ------------------------------------------

export const seedAllAchievements = () => {
    const definitions = [...getCatalogIndex().catalogsByCategory.values()].flatMap((catalog) => catalog.definitions);
    withTransaction(() => {
        achievementMutations.seedAchievements(definitions);
    });
    return definitions.length;
};


export const getAllCatalogCategories = (): AchievementCategory[] => {
    return [...getCatalogIndex().catalogsByCategory.keys()];
};


export const calculateCategory = (category: AchievementCategory) => {
    const catalog = getCatalogIndex().catalogsByCategory.get(category);
    if (!catalog) return { processed: 0, total: 0 };

    const achievements = achievementReads.getAchievementsByCategories([category]);

    const activeUserIds = catalog.mediaType !== null
        ? achievementReads.getActiveUserIdsForMediaType(catalog.mediaType)
        : undefined;

    const existingByAchievement = achievementReads.getProgressByAchievementIds(achievements.map(ach => ach.id));

    // Users who already permanently unlocked every achievement sharing calculator can be skipped
    const achsByCalculator = new Map<AchievementCalculation, Achievement[]>();
    for (const ach of achievements) {
        const calculator = catalog.getCalculator(ach.codeName);
        if (!calculator) continue;

        let list = achsByCalculator.get(calculator);
        if (!list) {
            list = [];
            achsByCalculator.set(calculator, list);
        }

        list.push(ach);
    }

    const excludeByCalculator = new Map<AchievementCalculation, Set<number>>();
    for (const [calculator, sharedAchs] of achsByCalculator) {
        let intersection: Set<number> | null = null;

        for (const ach of sharedAchs) {
            const completed = new Set<number>();
            for (const row of existingByAchievement.get(ach.id) ?? []) {
                if (row.completed) completed.add(row.userId);
            }

            if (intersection === null) {
                intersection = completed;
            }
            else {
                for (const uid of intersection) {
                    if (!completed.has(uid)) intersection.delete(uid);
                }
            }

            if (intersection.size === 0) break;
        }

        if (intersection && intersection.size > 0) {
            excludeByCalculator.set(calculator, intersection);
        }
    }

    let processed = 0;
    const memo = new Map<unknown, unknown>();
    const calcCache = new Map<AchievementCalculation, AchievementCalculationRow[]>();

    withTransaction(() => {
        for (const ach of achievements) {
            const calculator = catalog.getCalculator(ach.codeName);
            if (!calculator) continue;

            let rows = calcCache.get(calculator);
            if (!rows) {
                const excludeUserIds = excludeByCalculator.get(calculator);
                rows = calculator(undefined, { memo, excludeUserIds });
                calcCache.set(calculator, rows);
            }

            achievementMutations.upsertAchievementProgress(
                ach,
                rows,
                undefined,
                undefined,
                activeUserIds,
                existingByAchievement.get(ach.id) ?? [],
            );

            processed += 1;
        }
    });

    return { processed, total: achievements.length };
};


export const calculateAllAchievementsRarity = () => {
    withTransaction(() => achievementMutations.calculateAllAchievementsRarity());
};


// --- Real-Time Single-User Evaluation & Event Unlocks ---------------------

export const evaluateUserCategories = async (
    userId: number,
    categories: AchievementCategory[],
    triggers?: readonly AchievementTrigger[],
    scope?: Omit<AchievementEvaluationScope, "memo">,
): Promise<UnlockedAchievementToast[]> => {
    if (categories.length === 0 || (triggers !== undefined && triggers.length === 0)) return [];

    try {
        const { catalogsByCategory } = getCatalogIndex();
        const uniqueCategories = [...new Set(categories)];
        const hasMediaCategories = uniqueCategories.some(isMediaAchievementCategory);

        const activeMediaTypes = hasMediaCategories
            ? achievementReads.getActiveMediaTypesForUser(userId)
            : undefined;

        const activeMediaSet = activeMediaTypes ? new Set(activeMediaTypes) : null;

        const eligibleCategories = activeMediaSet
            ? uniqueCategories.filter((cat) => !isMediaAchievementCategory(cat) || activeMediaSet.has(cat))
            : uniqueCategories;

        if (eligibleCategories.length === 0) return [];

        const achievements = achievementReads.getAchievementsByCategories(eligibleCategories);
        if (achievements.length === 0) return [];

        const progressMap = achievementReads.getUserProgressMap(userId);
        const calcCache = new Map<AchievementCalculation, AchievementCalculationRow[]>();
        const evalScope: AchievementEvaluationScope = { ...scope, activeMediaTypes, memo: new Map() };

        const pendingWrites: Array<{
            ach: Achievement;
            rows: AchievementCalculationRow[];
            existing: { count: number; progress: number; completed: boolean; metadata: AchievementMetadata } | null;
        }> = [];

        for (const ach of achievements) {
            const existing = progressMap.get(ach.id) ?? null;
            if (existing?.completed) continue;

            const catalog = catalogsByCategory.get(ach.category);
            if (!catalog?.matchesTriggers(ach.codeName, triggers, evalScope.mediaType)) continue;

            const calculator = catalog.getCalculator(ach.codeName);
            if (!calculator) continue;

            let rows = calcCache.get(calculator);
            if (!rows) {
                rows = calculator(userId, evalScope);
                calcCache.set(calculator, rows);
            }

            const userRow = rows.find((row) => row.userId === userId);
            if (!userRow) {
                if (!existing || (existing.count === 0 && existing.metadata === null)) continue;
            }
            else if (!achievementMutations.resolveAchievementProgressUpdate(ach, userRow, existing)) {
                continue;
            }

            pendingWrites.push({ ach, rows, existing });
        }

        if (pendingWrites.length === 0) return [];

        const newlyUnlocked: UnlockedAchievementToast[] = [];
        withTransaction(() => {
            for (const { ach, rows, existing } of pendingWrites) {
                const unlocked = achievementMutations.upsertAchievementProgress(ach, rows, userId, existing);
                newlyUnlocked.push(...unlocked);
            }
        });

        if (newlyUnlocked.length > 0) {
            await invalidateOverviewStatsCache(userId);
        }

        return newlyUnlocked;
    }
    catch (err) {
        logger.warn({ err, userId, categories, triggers, scope }, "Failed to evaluate user achievements");
        return [];
    }
};


export const evaluateTriggers = (
    userId: number,
    triggers: AchievementTrigger | readonly AchievementTrigger[],
    scope?: Omit<AchievementEvaluationScope, "memo">,
): Promise<UnlockedAchievementToast[]> => {
    const triggerList = typeof triggers === "string" ? [triggers] : triggers;
    if (triggerList.length === 0) return Promise.resolve([]);

    const { wildcardCategories, categoriesByTrigger } = getCatalogIndex();
    const categories = new Set<AchievementCategory>(wildcardCategories);
    for (const trigger of triggerList) {
        const matched = categoriesByTrigger.get(trigger);
        if (!matched) continue;

        for (const category of matched) {
            if (scope?.mediaType && isMediaAchievementCategory(category) && category !== scope.mediaType) {
                continue;
            }

            categories.add(category);
        }
    }

    return evaluateUserCategories(userId, [...categories], triggerList, scope);
};


export const evaluateEvent = (userId: number, event: AchievementEvent): Promise<UnlockedAchievementToast[]> => {
    switch (event.type) {
        case "media-added":
            return evaluateTriggers(
                userId,
                getTriggersForStatus(event.status, event.mediaType),
                { mediaType: event.mediaType, mediaId: event.mediaId },
            );
        case "media-updated":
            return evaluateTriggers(
                userId,
                getTriggersForMediaUpdate(event.updateType, event.status, event.mediaType, event.statusChanged),
                { mediaType: event.mediaType, mediaId: event.mediaId, loggedAt: event.loggedAt },
            );
        case "media-continued":
            return evaluateTriggers(
                userId,
                event.completed ? ["progress", "completed", "active-status"] : ["progress"],
                { mediaType: event.mediaType, mediaId: event.mediaId },
            );
        case "wcf-round": {
            const triggers: AchievementTrigger[] = [];
            if (event.correct) {
                triggers.push("wcf-score");
                if (event.dateDifferenceDays < WCF_PHOTO_FINISH_MAX_DAYS) {
                    triggers.push("wcf-photo-finish");
                }
            }
            if (event.runEnded) {
                triggers.push("wcf-run-end");
            }
            return evaluateTriggers(userId, triggers);
        }
        case "media-settings-changed":
            if (event.enabledMediaTypes.length > 0) {
                return evaluateUserCategories(userId, [
                    AchievementCategory.GENERAL,
                    AchievementCategory.COMMUNITY,
                    AchievementCategory.SECRETS,
                    ...event.enabledMediaTypes,
                ]);
            }

            if (event.disabledMediaTypes.length > 0) {
                return evaluateUserCategories(userId, [
                    AchievementCategory.GENERAL,
                    AchievementCategory.COMMUNITY,
                ]);
            }

            return Promise.resolve([]);
    }
};


export const evaluateUserAll = (userId: number): Promise<UnlockedAchievementToast[]> => {
    return evaluateUserCategories(userId, getAllCatalogCategories());
};


export const unlockEventAchievement = async (
    userId: number,
    codeName: string,
    metadata: AchievementMetadata = null,
    cacheManager?: Pick<CacheManager, "del">,
): Promise<{
    recorded: boolean;
    unlocked: UnlockedAchievementToast | null;
}> => {
    try {
        const ach = achievementReads.getAchievementByCodeName(codeName);
        if (!ach) return { unlocked: null, recorded: false };

        const unlocked = withTransaction(() => achievementMutations.unlockEventAchievement(userId, ach, metadata));
        if (unlocked) {
            await invalidateOverviewStatsCache(userId, cacheManager);
        }

        return { unlocked, recorded: true };
    }
    catch (err) {
        logger.warn({ err, userId, codeName }, "Failed to unlock event achievement");
        return { unlocked: null, recorded: false };
    }
};
