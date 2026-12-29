import {getDbClient} from "@/server/database/async-storage";
import {AchievementCategory, MediaType} from "@/shared/utils/enums";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/shared/types/profile-custom.types";
import {achievement, userAchievement, userMediaSettings} from "@/server/database/schema";
import {and, asc, count, eq, gte, inArray, isNull, notInArray, or, sql} from "drizzle-orm";
import {getRaritySortValue, isRareAchievement, RARE_RARITY_THRESHOLD, ULTRA_RARE_RARITY_THRESHOLD} from "@/shared/utils/achievements";
import type {
    Achievement,
    AchievementMetadata,
    ProfileAchievementItem,
    ProfileAchievementsShowcase,
    UnlockedAchievementToast,
    UserAchievementItem,
} from "@/shared/types/achievements.types";


export const toUnlockedToast = (ach: Achievement, metadata: AchievementMetadata): UnlockedAchievementToast => ({
    metadata,
    id: ach.id,
    name: ach.name,
    icon: ach.icon,
    shape: ach.shape,
    rarity: ach.rarity,
    secret: ach.secret,
    pattern: ach.pattern,
    codeName: ach.codeName,
    category: ach.category,
    description: ach.description,
});


const computePerfectCategories = (items: UserAchievementItem[]): AchievementCategory[] => {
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
};


const getVisibilityConditionForUser = (userId: number) => {
    const activeMediaTypes = getActiveMediaTypesForUser(userId);
    return activeMediaTypes.length > 0
        ? or(isNull(achievement.mediaType), inArray(achievement.mediaType, activeMediaTypes))
        : isNull(achievement.mediaType);
};


export const getAllAchievements = (): Achievement[] => {
    return getDbClient()
        .select()
        .from(achievement)
        .orderBy(asc(achievement.category), asc(achievement.sortOrder), asc(achievement.id))
        .all();
};


export const getAchievementsByCategories = (categories: AchievementCategory[]): Achievement[] => {
    if (categories.length === 0) return [];
    return getDbClient()
        .select()
        .from(achievement)
        .where(inArray(achievement.category, categories))
        .orderBy(asc(achievement.category), asc(achievement.sortOrder), asc(achievement.id))
        .all();
};


export const getAchievementByCodeName = (codeName: string): Achievement | undefined => {
    return getDbClient()
        .select()
        .from(achievement)
        .where(eq(achievement.codeName, codeName))
        .get();
};


export const getActiveMediaTypesForUser = (userId: number): MediaType[] => {
    return getDbClient()
        .select({ mediaType: userMediaSettings.mediaType })
        .from(userMediaSettings)
        .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
        .all()
        .map((row) => row.mediaType);
};


export const getActiveUserIdsForMediaType = (mediaType: MediaType): Set<number> => {
    const rows = getDbClient()
        .select({ userId: userMediaSettings.userId })
        .from(userMediaSettings)
        .where(and(eq(userMediaSettings.mediaType, mediaType), eq(userMediaSettings.active, true)))
        .all();

    return new Set(rows.map((row) => row.userId));
};


export const getUserUnlockedCodeNames = (userId: number): { active: Set<string>; all: Set<string> } => {
    const activeMediaTypes = new Set(getActiveMediaTypesForUser(userId));
    const rows = getDbClient()
        .select({
            codeName: achievement.codeName,
            mediaType: achievement.mediaType,
        })
        .from(userAchievement)
        .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
        .where(and(eq(userAchievement.userId, userId), eq(userAchievement.completed, true)))
        .all();

    const all = new Set<string>();
    const active = new Set<string>();

    for (const row of rows) {
        all.add(row.codeName);
        if (row.mediaType === null || activeMediaTypes.has(row.mediaType)) {
            active.add(row.codeName);
        }
    }

    return { active, all };
};


export const getUserAchievements = (userId: number): UserAchievementItem[] => {
    const rows = getDbClient()
        .select({ achievement, progress: userAchievement })
        .from(achievement)
        .leftJoin(userAchievement, and(eq(userAchievement.achievementId, achievement.id), eq(userAchievement.userId, userId)))
        .where(getVisibilityConditionForUser(userId))
        .orderBy(asc(achievement.category), asc(achievement.sortOrder), asc(achievement.id))
        .all();

    return rows.map(({ achievement: ach, progress }) => ({
        ...ach,
        count: progress?.count ?? 0,
        progress: progress?.progress ?? 0,
        metadata: progress?.metadata ?? null,
        completed: progress?.completed ?? false,
        completedAt: progress?.completedAt ?? null,
    }));
};


export const getUserProgressMap = (userId: number): Map<number, {
    count: number;
    progress: number;
    completed: boolean;
    completedAt: string | null;
    metadata: AchievementMetadata;
}> => {
    const rows = getDbClient()
        .select({
            count: userAchievement.count,
            progress: userAchievement.progress,
            metadata: userAchievement.metadata,
            completed: userAchievement.completed,
            completedAt: userAchievement.completedAt,
            achievementId: userAchievement.achievementId,
        })
        .from(userAchievement)
        .where(eq(userAchievement.userId, userId))
        .all();

    return new Map(rows.map(row => [row.achievementId, row]));
};


export const countUnlockedAndRareAchievements = (userId?: number): { unlocked: number; rare: number } => {
    const db = getDbClient();

    const rareExpr = sql<number>`
        COALESCE(SUM(CASE WHEN ${achievement.rarity} > 0
        AND ${achievement.rarity} < ${RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END), 0)
    `;

    if (userId !== undefined) {
        const row = db
            .select({ unlocked: count(), rare: rareExpr })
            .from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .where(and(
                eq(userAchievement.userId, userId),
                eq(userAchievement.completed, true),
                getVisibilityConditionForUser(userId),
            ))
            .get();

        return {
            rare: row?.rare ?? 0,
            unlocked: row?.unlocked ?? 0,
        };
    }

    const row = db
        .select({ unlocked: count(), rare: rareExpr })
        .from(userAchievement)
        .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
        .leftJoin(userMediaSettings, and(
            eq(userMediaSettings.userId, userAchievement.userId),
            eq(userMediaSettings.mediaType, achievement.mediaType),
        ))
        .where(and(
            eq(userAchievement.completed, true),
            or(isNull(achievement.mediaType), eq(userMediaSettings.active, true)),
        ))
        .get();

    return {
        rare: row?.rare ?? 0,
        unlocked: row?.unlocked ?? 0,
    };
};


export const getProgressByAchievementIds = (achievementIds: number[]) => {
    const byAchievement = new Map<number, Array<{
        count: number;
        userId: number;
        progress: number;
        completed: boolean;
        metadata: AchievementMetadata;
    }>>();

    if (achievementIds.length === 0) return byAchievement;

    const rows = getDbClient()
        .select({
            count: userAchievement.count,
            userId: userAchievement.userId,
            progress: userAchievement.progress,
            metadata: userAchievement.metadata,
            completed: userAchievement.completed,
            achievementId: userAchievement.achievementId,
        })
        .from(userAchievement)
        .where(inArray(userAchievement.achievementId, achievementIds))
        .all();

    for (const row of rows) {
        let list = byAchievement.get(row.achievementId);

        if (!list) {
            list = [];
            byAchievement.set(row.achievementId, list);
        }

        list.push({
            count: row.count,
            userId: row.userId,
            progress: row.progress,
            metadata: row.metadata,
            completed: row.completed,
        });
    }

    return byAchievement;
};


export const getRecentUnlockedAchievements = (userId: number, since?: string, limit = 3, excludeCodes?: string[]): {
    totalNew: number;
    serverNow: string;
    seenCodes: string[];
    items: UnlockedAchievementToast[];
} => {
    const db = getDbClient();

    const serverNow = db.get<{ now: string }>(sql`SELECT datetime('now') AS now`)!.now;
    if (!since) return { serverNow, totalNew: 0, seenCodes: [], items: [] };

    const rows = db
        .select({
            achievement,
            metadata: userAchievement.metadata,
            completedAt: userAchievement.completedAt,
        })
        .from(userAchievement)
        .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
        .where(and(
            getVisibilityConditionForUser(userId),
            eq(userAchievement.userId, userId),
            eq(userAchievement.completed, true),
            gte(userAchievement.completedAt, since),
            excludeCodes && excludeCodes.length > 0 ? notInArray(achievement.codeName, excludeCodes) : undefined,
        ))
        .all();

    const sorted = rows.sort((a, b) =>
        getRaritySortValue(a.achievement.rarity) - getRaritySortValue(b.achievement.rarity)
        || (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
    );

    return {
        serverNow,
        totalNew: sorted.length,
        seenCodes: sorted.map((row) => row.achievement.codeName),
        items: sorted.slice(0, limit).map((row) => toUnlockedToast(row.achievement, row.metadata ?? null)),
    };
};


export const getProfileShowcase = (userId: number, pinnedCodeNames: string[] = []): ProfileAchievementsShowcase => {
    const allItems = getUserAchievements(userId);
    const perfectCategories = computePerfectCategories(allItems);

    const unlockedItems = allItems
        .filter((item): item is UserAchievementItem & { completedAt: string } => item.completed && item.completedAt !== null);

    const toShowcaseItem = (props: UserAchievementItem & { completedAt: string }): ProfileAchievementItem => {
        const {
            count: _c, target: _t, sortOrder: _so, progress: _p, completed: _co, mediaType: _mt, secret: _s, completedAt: _coa,
            ...item
        } = props;

        return item;
    }

    const unlockedByCode = new Map(unlockedItems.map((item) => [item.codeName, item]));
    const pinnedItems = pinnedCodeNames
        .map((code) => unlockedByCode.get(code))
        .filter((item): item is NonNullable<typeof item> => item !== undefined)
        .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS)
        .map(toShowcaseItem);

    const rarestItems = [...unlockedItems]
        .sort((a, b) => getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity) || b.completedAt.localeCompare(a.completedAt))
        .slice(0, PROFILE_MAX_PINNED_ACHIEVEMENTS)
        .map(toShowcaseItem);

    return {
        perfectCategories,
        totalAvailable: allItems.length,
        totalUnlocked: unlockedItems.length,
        mode: pinnedItems.length > 0 ? "pinned" : "rarest",
        items: pinnedItems.length > 0 ? pinnedItems : rarestItems,
        rareUnlocked: unlockedItems.filter((item) => isRareAchievement(item.rarity)).length,
    };
};


export const getUserAchievementsPageData = (targetUserId: number, viewerUserId?: number, pinnedCodeNames: string[] = []) => {
    const items = getUserAchievements(targetUserId);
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
        ? getUserProgressMap(viewerUserId)
        : null;
    const viewerActiveMediaTypes = viewerProgressMap && viewerUserId
        ? new Set(getActiveMediaTypesForUser(viewerUserId))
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
};
