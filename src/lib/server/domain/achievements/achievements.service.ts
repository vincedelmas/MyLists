import {logger} from "@/lib/server/core/logger";
import type {CacheManager} from "@/lib/server/core/cache-manager";
import {getUserStatsCacheKey} from "@/lib/server/core/cache-keys";
import {withTransaction} from "@/lib/server/database/async-storage";
import type {MediaRegistry} from "@/lib/server/domain/media/media.registries";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/lib/types/profile-custom.types";
import {AchievementCategory, MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {AchievementsRepository} from "@/lib/server/domain/achievements/achievements.repository";
import {createAppAchievementCatalogs, WCF_PHOTO_FINISH_MAX_DAYS} from "@/lib/server/domain/achievements/app-achievements.catalog";
import {getRaritySortValue, isMediaAchievementCategory, isRareAchievement, ULTRA_RARE_RARITY_THRESHOLD} from "@/lib/utils/achievements";
import {Achievement, AchievementMetadata, ProfileAchievementItem, ProfileAchievementsShowcase, UnlockedAchievementToast, UserAchievementItem} from "@/lib/types/achievements.types";
import {
    AchievementCalculation,
    AchievementCalculationRow,
    AchievementCatalog,
    AchievementEvaluationScope,
    AchievementTrigger,
} from "@/lib/server/domain/achievements/achievement-catalog";


export type AchievementEvent =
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
}


export class AchievementsService {
    private readonly wildcardCategories: Set<AchievementCategory>;
    private readonly catalogsByCategory: Map<AchievementCategory, AchievementCatalog>;
    private readonly categoriesByTrigger: Map<AchievementTrigger, Set<AchievementCategory>>;

    constructor(
        private repository: typeof AchievementsRepository,
        mediaAchievementsRegistry: MediaRegistry<Record<MediaType, AchievementCatalog>>,
        private cacheManager?: CacheManager,
    ) {
        this.wildcardCategories = new Set<AchievementCategory>();
        this.catalogsByCategory = new Map<AchievementCategory, AchievementCatalog>();
        this.categoriesByTrigger = new Map<AchievementTrigger, Set<AchievementCategory>>();

        for (const mediaType of Object.values(MediaType)) {
            this.registerCatalog(mediaAchievementsRegistry.get(mediaType));
        }

        for (const catalog of createAppAchievementCatalogs()) {
            this.registerCatalog(catalog);
        }
    }

    private registerCatalog(catalog: AchievementCatalog) {
        this.catalogsByCategory.set(catalog.category, catalog);

        if (catalog.matchesAnyTrigger) {
            this.wildcardCategories.add(catalog.category);
        }

        for (const trigger of catalog.triggers) {
            let categories = this.categoriesByTrigger.get(trigger);
            if (!categories) {
                categories = new Set<AchievementCategory>();
                this.categoriesByTrigger.set(trigger, categories);
            }
            categories.add(catalog.category);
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

        const activeUserIds = catalog.mediaType !== null
            ? this.repository.getActiveUserIdsForMediaType(catalog.mediaType)
            : undefined;

        const existingByAchievement = this.repository.getProgressByAchievementIds(achievements.map(ach => ach.id));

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

                this.repository.upsertAchievementProgress(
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
    }

    calculateAllAchievementsRarity() {
        withTransaction(() => this.repository.calculateAllAchievementsRarity());
    }

    // --- Real-Time Single-User Evaluation & Event Unlocks ---------------------

    async evaluateUserCategories(
        userId: number,
        categories: AchievementCategory[],
        triggers?: readonly AchievementTrigger[],
        scope?: Omit<AchievementEvaluationScope, "memo">,
    ): Promise<UnlockedAchievementToast[]> {
        if (categories.length === 0 || (triggers !== undefined && triggers.length === 0)) return [];

        try {
            const uniqueCategories = [...new Set(categories)];
            const hasMediaCategories = uniqueCategories.some(isMediaAchievementCategory);

            const activeMediaTypes = hasMediaCategories
                ? this.repository.getActiveMediaTypesForUser(userId)
                : undefined;

            const activeMediaSet = activeMediaTypes ? new Set(activeMediaTypes) : null;

            const eligibleCategories = activeMediaSet
                ? uniqueCategories.filter((cat) => !isMediaAchievementCategory(cat) || activeMediaSet.has(cat))
                : uniqueCategories;

            if (eligibleCategories.length === 0) return [];

            const achievements = this.repository.getAchievementsByCategories(eligibleCategories);
            if (achievements.length === 0) return [];

            const progressMap = this.repository.getUserProgressMap(userId);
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

                    const progress = completed ? 100 : Math.min(100, (safeValue * 100) / ach.target);
                    if (!completed && !existing && safeValue === 0 && !newLabel) continue;

                    if (
                        !completed
                        && existing
                        && existing.count === safeValue
                        && Math.abs(existing.progress - progress) < 0.001
                        && (existing.metadata?.label ?? null) === newLabel
                    ) {
                        continue;
                    }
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

            if (newlyUnlocked.length > 0) {
                await this.invalidateOverviewStatsCache(userId);
            }

            return newlyUnlocked;
        }
        catch (err) {
            logger.warn({ err, userId, categories, triggers, scope }, "Failed to evaluate user achievements");
            return [];
        }
    }

    evaluateTriggers(userId: number, triggers: AchievementTrigger | readonly AchievementTrigger[], scope?: Omit<AchievementEvaluationScope, "memo">): Promise<UnlockedAchievementToast[]> {
        const triggerList = typeof triggers === "string" ? [triggers] : triggers;
        if (triggerList.length === 0) return Promise.resolve([]);

        const categories = new Set<AchievementCategory>(this.wildcardCategories);
        for (const trigger of triggerList) {
            const matched = this.categoriesByTrigger.get(trigger);
            if (!matched) continue;

            for (const category of matched) {
                if (scope?.mediaType && isMediaAchievementCategory(category) && category !== scope.mediaType) {
                    continue;
                }

                categories.add(category);
            }
        }

        return this.evaluateUserCategories(userId, [...categories], triggerList, scope);
    }

    evaluateEvent(userId: number, event: AchievementEvent): Promise<UnlockedAchievementToast[]> {
        switch (event.type) {
            case "media-added":
                return this.evaluateTriggers(
                    userId,
                    getTriggersForStatus(event.status, event.mediaType),
                    { mediaType: event.mediaType, mediaId: event.mediaId },
                );
            case "media-updated":
                return this.evaluateTriggers(
                    userId,
                    getTriggersForMediaUpdate(event.updateType, event.status, event.mediaType, event.statusChanged),
                    { mediaType: event.mediaType, mediaId: event.mediaId, loggedAt: event.loggedAt },
                );
            case "media-continued":
                return this.evaluateTriggers(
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
                return this.evaluateTriggers(userId, triggers);
            }
            case "media-settings-changed":
                if (event.enabledMediaTypes.length > 0) {
                    return this.evaluateUserCategories(userId, [
                        AchievementCategory.GENERAL,
                        AchievementCategory.COMMUNITY,
                        AchievementCategory.SECRETS,
                        ...event.enabledMediaTypes,
                    ]);
                }

                if (event.disabledMediaTypes.length > 0) {
                    return this.evaluateUserCategories(userId, [
                        AchievementCategory.GENERAL,
                        AchievementCategory.COMMUNITY,
                    ]);
                }

                return Promise.resolve([]);
        }
    }

    evaluateUserAll(userId: number): Promise<UnlockedAchievementToast[]> {
        return this.evaluateUserCategories(userId, this.getAllCatalogCategories());
    }

    getRecentUnlockedAchievements(userId: number, since?: string, limit = 3, excludeCodes?: string[]) {
        return this.repository.getRecentUnlockedAchievements(userId, since, limit, excludeCodes);
    }

    async unlockEventAchievement(userId: number, codeName: string, metadata: AchievementMetadata = null): Promise<{
        recorded: boolean;
        unlocked: UnlockedAchievementToast | null;
    }> {
        try {
            const ach = this.repository.getAchievementByCodeName(codeName);
            if (!ach) return { unlocked: null, recorded: false };

            const unlocked = withTransaction(() => this.repository.unlockEventAchievement(userId, ach, metadata));
            if (unlocked) {
                await this.invalidateOverviewStatsCache(userId);
            }

            return { unlocked, recorded: true };
        }
        catch (err) {
            logger.warn({ err, userId, codeName }, "Failed to unlock event achievement");
            return { unlocked: null, recorded: false };
        }
    }

    private async invalidateOverviewStatsCache(userId: number) {
        if (!this.cacheManager) return;
        try {
            await this.cacheManager.del(getUserStatsCacheKey(userId, "overview"));
        }
        catch (err) {
            logger.warn({ err, userId }, "Failed to invalidate user overview stats cache");
        }
    }

    // --- Queries & View Models ------------------------------------------------

    getProfileShowcase(userId: number, pinnedCodeNames: string[] = []): ProfileAchievementsShowcase {
        const allItems = this.repository.getUserAchievements(userId);
        const perfectCategories = computePerfectCategories(allItems);

        const unlockedItems: ProfileAchievementItem[] = allItems
            .filter((item): item is UserAchievementItem & { completedAt: string } => item.completed && item.completedAt !== null)
            .map((item) => ({
                id: item.id,
                name: item.name,
                icon: item.icon,
                shape: item.shape,
                secret: item.secret,
                rarity: item.rarity,
                pattern: item.pattern,
                codeName: item.codeName,
                category: item.category,
                metadata: item.metadata,
                mediaType: item.mediaType,
                description: item.description,
                completedAt: item.completedAt,
            }));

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
        const rareUnlocked = unlocked.filter((item) => isRareAchievement(item.rarity)).length;

        const visiblePinnedCodeNames = pinnedCodeNames
            .filter((code) => unlockedCodeSet.has(code))
            .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS);

        const ultraRareUnlocked = unlocked.filter((item) => item.rarity !== null && item.rarity > 0
            && item.rarity < ULTRA_RARE_RARITY_THRESHOLD).length;

        const rarestUnlocked = [...unlocked]
            .sort((a, b) => getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity)
                || (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))[0] ?? null;

        const viewerProgressMap = viewerUserId && viewerUserId !== targetUserId
            ? this.repository.getUserProgressMap(viewerUserId)
            : null;
        const viewerActiveMediaTypes = viewerProgressMap && viewerUserId
            ? new Set(this.repository.getActiveMediaTypesForUser(viewerUserId))
            : null;

        const itemsWithComparison = items.map((item) => {
            const viewerAllowed = item.mediaType === null || viewerActiveMediaTypes?.has(item.mediaType);
            const viewerEntry = viewerAllowed ? viewerProgressMap?.get(item.id) : undefined;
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


function getTriggersForStatus(status?: Status, mediaType?: MediaType): AchievementTrigger[] {
    const isTv = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME;

    if (status === Status.COMPLETED) return isTv ? ["completed", "active-status", "progress"] : ["completed", "active-status"];
    if (status === Status.PLANNED) return ["planned"];
    if (status === Status.DROPPED) return ["dropped"];
    if (status === Status.RANDOM) return [];

    return isTv ? ["active-status", "progress"] : ["active-status"];
}


function getTriggersForMediaUpdate(updateType: UpdateType, status?: Status, mediaType?: MediaType, statusChanged?: boolean): AchievementTrigger[] {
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
}
