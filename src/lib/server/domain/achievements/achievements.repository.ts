import {timeRequiredForLevel} from "@/lib/utils/media/level";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AchievementCategory, MediaType} from "@/lib/utils/enums";
import {and, asc, count, eq, gte, inArray, isNull, notInArray, or, sql} from "drizzle-orm";
import {achievement, user, userAchievement, userMediaSettings} from "@/lib/server/database/schema";
import type {AchievementCalculationRow} from "@/lib/server/domain/achievements/achievement-catalog";
import {getRaritySortValue, RARE_RARITY_THRESHOLD, RARITY_MIN_LEVEL} from "@/lib/utils/achievements";
import {Achievement, AchievementMetadata, AchievementSeedData, UnlockedAchievementToast, UserAchievementItem} from "@/lib/types/achievements.types";


const toUnlockedToast = (ach: Achievement, metadata: AchievementMetadata): UnlockedAchievementToast => ({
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


export class AchievementsRepository {
    static seedAchievements(definitions: readonly AchievementSeedData[]) {
        const tx = getDbClient();

        for (const def of definitions) {
            tx.insert(achievement)
                .values({
                    name: def.name,
                    icon: def.icon,
                    shape: def.shape,
                    target: def.target,
                    pattern: def.pattern,
                    codeName: def.codeName,
                    category: def.category,
                    sortOrder: def.sortOrder,
                    mediaType: def.mediaType,
                    secret: def.secret ?? false,
                    description: def.description,
                }).onConflictDoUpdate({
                target: achievement.codeName,
                set: {
                    name: def.name,
                    icon: def.icon,
                    shape: def.shape,
                    target: def.target,
                    pattern: def.pattern,
                    category: def.category,
                    mediaType: def.mediaType,
                    sortOrder: def.sortOrder,
                    secret: def.secret ?? false,
                    description: def.description,
                },
            }).run();
        }

        const validCodeNames = definitions.map((def) => def.codeName);
        if (validCodeNames.length > 0) {
            tx.delete(achievement)
                .where(notInArray(achievement.codeName, validCodeNames))
                .run();
        }
    }

    static getAllAchievements(): Achievement[] {
        return getDbClient()
            .select()
            .from(achievement)
            .orderBy(asc(achievement.category), asc(achievement.sortOrder), asc(achievement.id))
            .all();
    }

    static getAchievementsByCategories(categories: AchievementCategory[]): Achievement[] {
        if (categories.length === 0) return [];
        return getDbClient()
            .select()
            .from(achievement)
            .where(inArray(achievement.category, categories))
            .orderBy(asc(achievement.category), asc(achievement.sortOrder), asc(achievement.id))
            .all();
    }

    static getAchievementByCodeName(codeName: string): Achievement | undefined {
        return getDbClient()
            .select()
            .from(achievement)
            .where(eq(achievement.codeName, codeName))
            .get();
    }

    static getActiveMediaTypesForUser(userId: number): MediaType[] {
        return getDbClient()
            .select({ mediaType: userMediaSettings.mediaType })
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true)))
            .all()
            .map((row) => row.mediaType);
    }

    static getActiveUserIdsForMediaType(mediaType: MediaType): Set<number> {
        const rows = getDbClient()
            .select({ userId: userMediaSettings.userId })
            .from(userMediaSettings)
            .where(and(eq(userMediaSettings.mediaType, mediaType), eq(userMediaSettings.active, true)))
            .all();

        return new Set(rows.map((row) => row.userId));
    }

    static getUserUnlockedCodeNames(userId: number): { active: Set<string>; all: Set<string> } {
        const activeMediaTypes = new Set(this.getActiveMediaTypesForUser(userId));
        const rows = getDbClient()
            .select({
                codeName: achievement.codeName,
                mediaType: achievement.mediaType,
            }).from(userAchievement)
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
    }

    static getUserAchievements(userId: number): UserAchievementItem[] {
        const activeMediaTypes = this.getActiveMediaTypesForUser(userId);

        const visibilityCondition = activeMediaTypes.length > 0
            ? or(isNull(achievement.mediaType), inArray(achievement.mediaType, activeMediaTypes))
            : isNull(achievement.mediaType);

        const rows = getDbClient()
            .select({ achievement, progress: userAchievement })
            .from(achievement)
            .leftJoin(userAchievement, and(eq(userAchievement.achievementId, achievement.id), eq(userAchievement.userId, userId)))
            .where(visibilityCondition)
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
    }

    static getUserProgressMap(userId: number): Map<number, {
        count: number;
        progress: number;
        completed: boolean;
        completedAt: string | null;
        metadata: AchievementMetadata;
    }> {
        const rows = getDbClient()
            .select({
                count: userAchievement.count,
                progress: userAchievement.progress,
                metadata: userAchievement.metadata,
                completed: userAchievement.completed,
                completedAt: userAchievement.completedAt,
                achievementId: userAchievement.achievementId,
            }).from(userAchievement)
            .where(eq(userAchievement.userId, userId))
            .all();

        return new Map(rows.map(row => [row.achievementId, row]));
    }

    static countUnlockedAndRareAchievements(userId?: number): { unlocked: number; rare: number } {
        const db = getDbClient();

        const rareExpr = sql<number>`
            COALESCE(SUM(CASE WHEN ${achievement.rarity} > 0 
            AND ${achievement.rarity} < ${RARE_RARITY_THRESHOLD} THEN 1 ELSE 0 END), 0)
        `;

        if (userId !== undefined) {
            const activeMediaTypes = this.getActiveMediaTypesForUser(userId);

            const visibilityCondition = activeMediaTypes.length > 0
                ? or(isNull(achievement.mediaType), inArray(achievement.mediaType, activeMediaTypes))
                : isNull(achievement.mediaType);

            const row = db
                .select({ unlocked: count(), rare: rareExpr })
                .from(userAchievement)
                .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
                .where(and(
                    eq(userAchievement.userId, userId),
                    eq(userAchievement.completed, true),
                    visibilityCondition,
                )).get();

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
            )).where(and(
                eq(userAchievement.completed, true),
                or(isNull(achievement.mediaType), eq(userMediaSettings.active, true)),
            )).get();

        return {
            rare: row?.rare ?? 0,
            unlocked: row?.unlocked ?? 0,
        };
    }

    static getProgressByAchievementIds(achievementIds: number[]) {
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
            }).from(userAchievement)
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
    }

    static upsertAchievementProgress(
        ach: Achievement,
        rows: AchievementCalculationRow[],
        scopedUserId?: number,
        preloadedUserProgress?: { count: number; progress: number; completed: boolean; metadata: AchievementMetadata } | null,
        activeUserIds?: Set<number>,
        preloadedAchievementRows?: Array<{ userId: number; count: number; progress: number; metadata: AchievementMetadata; completed: boolean }>,
    ): UnlockedAchievementToast[] {
        const db = getDbClient();
        const now = sql`datetime('now')`;

        const existingRows = preloadedAchievementRows !== undefined
            ? preloadedAchievementRows
            : scopedUserId !== undefined && preloadedUserProgress !== undefined
                ? (preloadedUserProgress ? [{ userId: scopedUserId, ...preloadedUserProgress }] : [])
                : db
                    .select({
                        count: userAchievement.count,
                        userId: userAchievement.userId,
                        progress: userAchievement.progress,
                        metadata: userAchievement.metadata,
                        completed: userAchievement.completed,
                    }).from(userAchievement)
                    .where(and(
                        eq(userAchievement.achievementId, ach.id),
                        scopedUserId !== undefined ? eq(userAchievement.userId, scopedUserId) : undefined,
                    )).all();

        const seenUsers = new Set<number>();
        const newlyUnlocked: UnlockedAchievementToast[] = [];
        const existingByUser = new Map(existingRows.map((row) => [row.userId, row]));

        for (const row of rows) {
            if (scopedUserId !== undefined && row.userId !== scopedUserId) continue;
            if (activeUserIds && !activeUserIds.has(row.userId)) continue;
            seenUsers.add(row.userId);

            const existing = existingByUser.get(row.userId);
            // Permanent unlock: once earned, never overwrite completedAt, progress, or snapshot metadata.
            if (existing?.completed) continue;

            const safeValue = Math.max(0, Number(row.value) || 0);
            const completed = safeValue >= ach.target;

            // Narrow single-item checks only advance progress, never regress locked counts or write zeros.
            if (row.monotonic && !completed) {
                if (safeValue === 0) continue;
                if (existing && safeValue <= existing.count) continue;
            }

            const progress = completed ? 100 : Math.min(100, (safeValue * 100) / ach.target);
            const metadata: AchievementMetadata = row.label ? { label: row.label } : null;
            if (
                !completed
                && existing
                && existing.count === safeValue
                && Math.abs(existing.progress - progress) < 0.001
                && (existing.metadata?.label ?? null) === (metadata?.label ?? null)
            ) {
                continue;
            }
            if (!completed && !existing && safeValue === 0 && !metadata) {
                continue;
            }

            const saved = db.insert(userAchievement)
                .values({
                    progress,
                    metadata,
                    completed,
                    count: safeValue,
                    userId: row.userId,
                    achievementId: ach.id,
                    lastCalculatedAt: now as unknown as string,
                    completedAt: completed ? (now as unknown as string) : null,
                })
                .onConflictDoUpdate({
                    target: [userAchievement.userId, userAchievement.achievementId],
                    setWhere: eq(userAchievement.completed, false),
                    set: {
                        count: sql`excluded.count`,
                        progress: sql`excluded.progress`,
                        metadata: sql`excluded.metadata`,
                        completed: sql`excluded.completed`,
                        completedAt: sql`excluded.completed_at`,
                        lastCalculatedAt: excludedLastCalculated(),
                    },
                })
                .returning({ completed: userAchievement.completed })
                .get();

            if (completed && saved?.completed) {
                newlyUnlocked.push(toUnlockedToast(ach, metadata));
            }
        }

        // Reset locked rows whose value dropped to 0 (no longer returned by calculation)
        const lockedToZero = existingRows
            .filter((row) =>
                !row.completed
                && (!activeUserIds || activeUserIds.has(row.userId))
                && !seenUsers.has(row.userId)
                && (row.count > 0 || row.metadata !== null),
            )
            .map((row) => row.userId);

        for (let offset = 0; offset < lockedToZero.length; offset += 500) {
            const chunk = lockedToZero.slice(offset, offset + 500);
            db.update(userAchievement)
                .set({
                    count: 0,
                    progress: 0,
                    metadata: null,
                    lastCalculatedAt: now as unknown as string,
                })
                .where(and(
                    eq(userAchievement.achievementId, ach.id),
                    eq(userAchievement.completed, false),
                    inArray(userAchievement.userId, chunk),
                ))
                .run();
        }

        return newlyUnlocked;
    }

    static unlockEventAchievement(userId: number, ach: Achievement, metadata: AchievementMetadata = null): UnlockedAchievementToast | null {
        const db = getDbClient();

        const existing = db
            .select({ completed: userAchievement.completed })
            .from(userAchievement)
            .where(and(eq(userAchievement.userId, userId), eq(userAchievement.achievementId, ach.id)))
            .get();

        if (existing?.completed) return null;

        const now = sql`datetime('now')`;

        const saved = db.insert(userAchievement)
            .values({
                userId,
                metadata,
                progress: 100,
                completed: true,
                count: ach.target,
                achievementId: ach.id,
                completedAt: now as unknown as string,
                lastCalculatedAt: now as unknown as string,
            })
            .onConflictDoUpdate({
                target: [userAchievement.userId, userAchievement.achievementId],
                setWhere: eq(userAchievement.completed, false),
                set: {
                    progress: 100,
                    completed: true,
                    count: ach.target,
                    lastCalculatedAt: excludedLastCalculated(),
                    metadata: sql`COALESCE(${userAchievement.metadata}, excluded.metadata)`,
                    completedAt: sql`COALESCE(${userAchievement.completedAt}, datetime('now'))`,
                },
            })
            .returning({ completed: userAchievement.completed })
            .get();

        return saved ? toUnlockedToast(ach, metadata) : null;
    }

    static calculateAllAchievementsRarity() {
        const db = getDbClient();
        const minTimeMinutes = timeRequiredForLevel(RARITY_MIN_LEVEL);

        const eligibleGlobalUsers = db
            .select({ userId: user.id })
            .from(user)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, user.id),
                eq(userMediaSettings.active, true),
            )).where(eq(user.emailVerified, true))
            .groupBy(user.id)
            .having(sql`COALESCE(SUM(${userMediaSettings.timeSpent}), 0) >= ${minTimeMinutes}`)
            .as("eligible_global_users");

        const eligibleGlobalCount = db
            .select({ count: count() })
            .from(eligibleGlobalUsers)
            .get()?.count ?? 0;

        const eligibleUsersByMedia = new Map(
            db.select({
                count: count(),
                mediaType: userMediaSettings.mediaType,
            }).from(userMediaSettings)
                .innerJoin(user, eq(userMediaSettings.userId, user.id))
                .where(and(
                    eq(userMediaSettings.active, true),
                    gte(userMediaSettings.timeSpent, minTimeMinutes),
                    eq(user.emailVerified, true),
                )).groupBy(userMediaSettings.mediaType)
                .all()
                .map((row) => [row.mediaType, row.count]),
        );

        const unlockedByAchievement = new Map<number, number>();

        const globalCompletedRows = db
            .select({
                count: count(),
                achievementId: userAchievement.achievementId,
            }).from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .innerJoin(eligibleGlobalUsers, eq(userAchievement.userId, eligibleGlobalUsers.userId))
            .where(and(eq(userAchievement.completed, true), isNull(achievement.mediaType)))
            .groupBy(userAchievement.achievementId)
            .all();

        for (const row of globalCompletedRows) {
            unlockedByAchievement.set(row.achievementId, row.count);
        }

        const mediaCompletedRows = db
            .select({
                count: count(),
                achievementId: userAchievement.achievementId,
            }).from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .innerJoin(user, eq(userAchievement.userId, user.id))
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, userAchievement.userId),
                eq(userMediaSettings.mediaType, achievement.mediaType),
                eq(userMediaSettings.active, true),
                gte(userMediaSettings.timeSpent, minTimeMinutes),
            )).where(and(
                eq(userAchievement.completed, true),
                eq(user.emailVerified, true),
            )).groupBy(userAchievement.achievementId)
            .all();

        for (const row of mediaCompletedRows) {
            unlockedByAchievement.set(row.achievementId, row.count);
        }

        const allAchievements = this.getAllAchievements();
        for (const ach of allAchievements) {
            const eligibleUsers = ach.mediaType
                ? (eligibleUsersByMedia.get(ach.mediaType) ?? 0)
                : eligibleGlobalCount;

            const completedCount = unlockedByAchievement.get(ach.id) ?? 0;
            const nextRarity = eligibleUsers === 0
                ? null
                : completedCount === 0
                    ? 0
                    : Math.max(0.01, Math.min(100, Number(((100 * completedCount) / eligibleUsers).toFixed(2))));

            if (ach.rarity === nextRarity) continue;

            db.update(achievement)
                .set({ rarity: nextRarity })
                .where(eq(achievement.id, ach.id))
                .run();
        }
    }

    static getRecentUnlockedAchievements(userId: number, since?: string, limit = 3, excludeCodes?: string[]): {
        totalNew: number;
        serverNow: string;
        seenCodes: string[];
        items: UnlockedAchievementToast[];
    } {
        const db = getDbClient();

        const serverNow = db.get<{ now: string }>(sql`SELECT datetime('now') AS now`)!.now;
        if (!since) return { serverNow, totalNew: 0, seenCodes: [], items: [] };

        const activeMediaTypes = this.getActiveMediaTypesForUser(userId);
        const visibilityCondition = activeMediaTypes.length > 0
            ? or(isNull(achievement.mediaType), inArray(achievement.mediaType, activeMediaTypes))
            : isNull(achievement.mediaType);

        const rows = db
            .select({
                achievement,
                metadata: userAchievement.metadata,
                completedAt: userAchievement.completedAt,
            }).from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .where(and(
                visibilityCondition,
                eq(userAchievement.userId, userId),
                eq(userAchievement.completed, true),
                gte(userAchievement.completedAt, since),
                excludeCodes && excludeCodes.length > 0 ? notInArray(achievement.codeName, excludeCodes) : undefined,
            )).all();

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
    }
}


function excludedLastCalculated() {
    return sql`excluded.last_calculated_at`;
}
