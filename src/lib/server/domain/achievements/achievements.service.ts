import {logger} from "@/lib/server/core/logger";
import {withTransaction} from "@/lib/server/database/async-storage";
import type {MediaRegistry} from "@/lib/server/domain/media/media.registries";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/lib/types/profile-custom.types";
import {AchievementCategory, MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {AchievementsRepository} from "@/lib/server/domain/achievements/achievements.repository";
import {createAppAchievementCatalogs} from "@/lib/server/domain/achievements/app-achievements.catalog";
import {getRaritySortValue, isRareAchievement, ULTRA_RARE_RARITY_THRESHOLD} from "@/lib/utils/achievements";
import {Achievement, AchievementMetadata, ProfileAchievementsShowcase, UnlockedAchievementToast, UserAchievementItem} from "@/lib/types/achievements.types";
import {
    AchievementCalculation,
    AchievementCalculationRow,
    AchievementCatalog,
    AchievementEvaluationScope,
    AchievementTrigger,
} from "@/lib/server/domain/achievements/achievement-catalog";


export class AchievementsService {
    private readonly catalogsByCategory: Map<AchievementCategory, AchievementCatalog>;

    constructor(
        private repository: typeof AchievementsRepository,
        mediaAchievementsRegistry: MediaRegistry<Record<MediaType, AchievementCatalog>>,
    ) {
        this.catalogsByCategory = new Map<AchievementCategory, AchievementCatalog>();

        for (const mediaType of Object.values(MediaType)) {
            const catalog = mediaAchievementsRegistry.get(mediaType);
            this.catalogsByCategory.set(catalog.category, catalog);
        }

        for (const catalog of createAppAchievementCatalogs()) {
            this.catalogsByCategory.set(catalog.category, catalog);
        }
    }

    // --- Seeding & Batch Calculation ------------------------------------------

    seedAllAchievements() {
        const definitions = [...this.catalogsByCategory.values()].flatMap((catalog) => catalog.definitions);
        withTransaction(() => {
            this.repository.seedAchievements(definitions);
        });
        return definitions.length;
    }

    getAllCatalogCategories(): AchievementCategory[] {
        return [...this.catalogsByCategory.keys()];
    }

    calculateCategory(category: AchievementCategory) {
        const catalog = this.catalogsByCategory.get(category);
        if (!catalog) return { processed: 0, total: 0 };

        const achievements = this.repository.getAchievementsByCategories([category]);
        const calcCache = new Map<AchievementCalculation, AchievementCalculationRow[]>();
        const scope: AchievementEvaluationScope = { memo: new Map() };
        let processed = 0;

        for (const ach of achievements) {
            const calculator = catalog.getCalculator(ach.codeName);
            if (!calculator) continue;

            let rows = calcCache.get(calculator);
            if (!rows) {
                rows = calculator(undefined, scope);
                calcCache.set(calculator, rows);
            }

            withTransaction(() => this.repository.upsertAchievementProgress(ach, rows));
            processed += 1;
        }

        return { processed, total: achievements.length };
    }

    calculateAllAchievementsRarity() {
        withTransaction(() => this.repository.calculateAllAchievementsRarity());
    }

    // --- Real-Time Single-User Evaluation & Event Unlocks ---------------------

    evaluateUserCategories(
        userId: number,
        categories: AchievementCategory[],
        triggers?: readonly AchievementTrigger[],
        scope?: Omit<AchievementEvaluationScope, "memo">,
    ): UnlockedAchievementToast[] {
        if (categories.length === 0) return [];

        try {
            const uniqueCategories = [...new Set(categories)];
            const achievements = this.repository.getAchievementsByCategories(uniqueCategories);
            if (achievements.length === 0) return [];

            const progressMap = this.repository.getUserProgressMap(userId);
            const calcCache = new Map<AchievementCalculation, AchievementCalculationRow[]>();
            const evalScope: AchievementEvaluationScope = { ...scope, memo: new Map() };
            const pendingWrites: Array<{
                ach: Achievement;
                rows: AchievementCalculationRow[];
                existing: { count: number; completed: boolean; metadata: AchievementMetadata } | null;
            }> = [];

            for (const ach of achievements) {
                const existing = progressMap.get(ach.id) ?? null;
                if (existing?.completed) continue;

                const catalog = this.catalogsByCategory.get(ach.category);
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
                else {
                    const safeValue = Math.max(0, Number(userRow.value) || 0);
                    const completed = safeValue >= ach.target;
                    const newLabel = userRow.label || null;
                    if (userRow.monotonic && !completed && (safeValue === 0 || (existing !== null && safeValue <= existing.count))) {
                        continue;
                    }
                    if (!completed && !existing && safeValue === 0 && !newLabel) continue;
                    if (!completed && existing && existing.count === safeValue && (existing.metadata?.label ?? null) === newLabel) continue;
                }

                pendingWrites.push({ ach, rows, existing });
            }

            if (pendingWrites.length === 0) return [];

            const newlyUnlocked: UnlockedAchievementToast[] = [];
            withTransaction(() => {
                for (const { ach, rows, existing } of pendingWrites) {
                    const unlocked = this.repository.upsertAchievementProgress(ach, rows, userId, existing);
                    newlyUnlocked.push(...unlocked);
                }
            });

            return newlyUnlocked;
        }
        catch (err) {
            logger.warn({ err, userId, categories, triggers, scope }, "Failed to evaluate user achievements");
            return [];
        }
    }

    evaluateUserMediaUpdate(
        userId: number,
        mediaType: MediaType,
        updateType: UpdateType,
        status?: Status,
        mediaId?: number,
    ): UnlockedAchievementToast[] {
        const triggers = getTriggersForMediaUpdate(updateType, status);
        return this.evaluateUserCategories(
            userId,
            [mediaType, AchievementCategory.GENERAL, AchievementCategory.SECRETS],
            triggers,
            { mediaType, mediaId },
        );
    }

    evaluateUserAll(userId: number): UnlockedAchievementToast[] {
        return this.evaluateUserCategories(userId, this.getAllCatalogCategories());
    }

    getRecentUnlockedAchievements(userId: number, since?: string, limit = 3) {
        return this.repository.getRecentUnlockedAchievements(userId, since, limit);
    }

    unlockEventAchievement(userId: number, codeName: string, metadata: AchievementMetadata = null): UnlockedAchievementToast | null {
        try {
            const ach = this.repository.getAchievementByCodeName(codeName);
            if (!ach) return null;

            return withTransaction(() => this.repository.unlockEventAchievement(userId, ach, metadata));
        }
        catch (err) {
            logger.warn({ err, userId, codeName }, "Failed to unlock event achievement");
            return null;
        }
    }

    // --- Queries & View Models ------------------------------------------------

    getAdminAchievementsOverview() {
        return this.repository.getAdminAchievementsOverview();
    }

    getProfileShowcase(userId: number, pinnedCodeNames: string[] = []): ProfileAchievementsShowcase {
        const allItems = this.repository.getUserAchievements(userId);
        const unlockedItems = this.repository.getUnlockedAchievementsForProfile(userId);
        const perfectCategories = computePerfectCategories(allItems);

        const unlockedByCode = new Map(unlockedItems.map((item) => [item.codeName, item]));
        const pinnedItems = pinnedCodeNames
            .map((code) => unlockedByCode.get(code))
            .filter((item): item is NonNullable<typeof item> => item !== undefined)
            .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

        const rarestItems = [...unlockedItems]
            .sort((a, b) => getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity) || b.completedAt.localeCompare(a.completedAt))
            .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

        return {
            perfectCategories,
            totalAvailable: allItems.length,
            totalUnlocked: unlockedItems.length,
            mode: pinnedItems.length > 0 ? "pinned" : "rarest",
            items: pinnedItems.length > 0 ? pinnedItems : rarestItems,
            rareUnlocked: unlockedItems.filter((item) => isRareAchievement(item.rarity)).length,
        };
    }

    getUserAchievementsPageData(targetUserId: number, viewerUserId?: number, pinnedCodeNames: string[] = []) {
        const items = this.repository.getUserAchievements(targetUserId);
        const perfectCategories = computePerfectCategories(items);

        const unlocked = items.filter((item) => item.completed);
        const unlockedCodeSet = new Set(unlocked.map((item) => item.codeName));
        const visiblePinnedCodeNames = pinnedCodeNames.filter((code) => unlockedCodeSet.has(code));
        const rareUnlocked = unlocked.filter((item) => isRareAchievement(item.rarity)).length;

        const ultraRareUnlocked = unlocked.filter((item) => item.rarity !== null && item.rarity > 0
            && item.rarity < ULTRA_RARE_RARITY_THRESHOLD).length;

        const rarestUnlocked = [...unlocked]
            .sort((a, b) => getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity)
                || (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0] ?? null;

        const viewerProgressMap = viewerUserId && viewerUserId !== targetUserId
            ? this.repository.getUserProgressMap(viewerUserId)
            : null;

        const itemsWithComparison = items.map((item) => {
            const viewerEntry = viewerProgressMap?.get(item.id);
            return {
                ...item,
                viewerProgress: viewerProgressMap
                    ? {
                        completed: viewerEntry?.completed ?? false,
                        count: viewerEntry?.count ?? 0,
                        progress: viewerEntry?.progress ?? 0,
                        completedAt: viewerEntry?.completedAt ?? null,
                    }
                    : null,
            };
        });

        return {
            pinnedCodeNames: visiblePinnedCodeNames,
            items: itemsWithComparison,
            summary: {
                rareUnlocked,
                ultraRareUnlocked,
                perfectCategories,
                totalAvailable: items.length,
                totalUnlocked: unlocked.length,
                completionPercent: items.length > 0 ? (unlocked.length / items.length) * 100 : 0,
                rarestUnlocked: rarestUnlocked
                    ? {
                        id: rarestUnlocked.id,
                        icon: rarestUnlocked.icon,
                        name: rarestUnlocked.name,
                        shape: rarestUnlocked.shape,
                        rarity: rarestUnlocked.rarity,
                        pattern: rarestUnlocked.pattern,
                        category: rarestUnlocked.category,
                    }
                    : null,
            },
        };
    }

    getAchievementCatalogMap(): ReadonlyMap<AchievementCategory, AchievementCatalog> {
        return this.catalogsByCategory;
    }

    getAllAchievements(): Achievement[] {
        return this.repository.getAllAchievements();
    }
}


function computePerfectCategories(items: UserAchievementItem[]): AchievementCategory[] {
    const countsByCategory = new Map<AchievementCategory, { total: number; unlocked: number }>();

    for (const item of items) {
        const current = countsByCategory.get(item.category) ?? { total: 0, unlocked: 0 };
        current.total += 1;

        if (item.completed) current.unlocked += 1;
        countsByCategory.set(item.category, current);
    }

    const perfected: AchievementCategory[] = [];
    for (const [category, stats] of countsByCategory.entries()) {
        if (stats.total > 0 && stats.unlocked === stats.total) {
            perfected.push(category);
        }
    }

    return perfected;
}


export function getTriggersForStatus(status?: Status): AchievementTrigger[] {
    if (status === Status.COMPLETED) return ["completed", "active-status"];
    if (status === Status.PLANNED) return ["planned"];
    if (status === Status.DROPPED) return ["dropped"];
    return ["active-status"];
}


function getTriggersForMediaUpdate(updateType: UpdateType, status?: Status): AchievementTrigger[] {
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
            return getTriggersForStatus(status);
        case UpdateType.TV:
        case UpdateType.PAGE:
        case UpdateType.CHAPTER:
        case UpdateType.PLAYTIME:
            if (status === Status.COMPLETED) return ["progress", "completed", "active-status"];
            if (status === Status.DROPPED) return ["progress", "dropped"];
            return ["progress"];
    }
}
