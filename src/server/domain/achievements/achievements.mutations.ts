import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {RARITY_MIN_LEVEL} from "@/shared/utils/achievements";
import {timeRequiredForLevel} from "@/shared/utils/media/level";
import {and, count, eq, gte, inArray, isNull, notInArray, sql} from "drizzle-orm";
import * as achievementReads from "@/server/domain/achievements/achievements.reads";
import {achievement, user, userAchievement, userMediaSettings} from "@/server/database/schema";
import type {AchievementCalculationRow} from "@/server/domain/achievements/achievement-catalog";
import type {Achievement, AchievementMetadata, AchievementSeedData, UnlockedAchievementToast} from "@/shared/types/achievements.types";


const excludedLastCalculated = () => sql`excluded.last_calculated_at`;


export const resolveAchievementProgressUpdate = (
    ach: Achievement,
    row: AchievementCalculationRow,
    existing: { count: number; progress: number; completed: boolean; metadata: AchievementMetadata } | null | undefined,
) => {
    const safeValue = Math.max(0, Number(row.value) || 0);
    const completed = safeValue >= ach.target;

    // Narrow single-item checks only advance progress, never regress locked counts or write zeros.
    if (row.monotonic && !completed && (safeValue === 0 || (existing && safeValue <= existing.count))) {
        return null;
    }

    const progress = completed ? 100 : Math.min(100, (safeValue * 100) / ach.target);
    const metadata: AchievementMetadata = row.label ? { label: row.label } : null;

    if (!completed && !existing && safeValue === 0 && !metadata) return null;
    if (
        !completed
        && existing
        && existing.count === safeValue
        && Math.abs(existing.progress - progress) < 0.001
        && (existing.metadata?.label ?? null) === (metadata?.label ?? null)
    ) {
        return null;
    }

    return { count: safeValue, progress, completed, metadata };
};


export const seedAchievements = (definitions: readonly AchievementSeedData[]) => {
    const tx = getDbClient();

    for (const def of definitions) {
        const fields = {
            name: def.name,
            icon: def.icon,
            shape: def.shape,
            target: def.target,
            pattern: def.pattern,
            category: def.category,
            sortOrder: def.sortOrder,
            mediaType: def.mediaType,
            secret: def.secret ?? false,
            description: def.description,
        };

        tx.insert(achievement)
            .values({ ...fields, codeName: def.codeName })
            .onConflictDoUpdate({ target: achievement.codeName, set: fields })
            .run();
    }

    const validCodeNames = definitions.map((def) => def.codeName);
    if (validCodeNames.length > 0) {
        tx.delete(achievement)
            .where(notInArray(achievement.codeName, validCodeNames))
            .run();
    }
};


export const upsertAchievementProgress = (
    ach: Achievement,
    rows: AchievementCalculationRow[],
    scopedUserId?: number,
    preloadedUserProgress?: { count: number; progress: number; completed: boolean; metadata: AchievementMetadata } | null,
    activeUserIds?: Set<number>,
    preloadedAchievementRows?: Array<{ userId: number; count: number; progress: number; metadata: AchievementMetadata; completed: boolean }>,
): UnlockedAchievementToast[] => {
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
                })
                .from(userAchievement)
                .where(and(
                    eq(userAchievement.achievementId, ach.id),
                    scopedUserId !== undefined ? eq(userAchievement.userId, scopedUserId) : undefined,
                ))
                .all();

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

        const next = resolveAchievementProgressUpdate(ach, row, existing);
        if (!next) continue;

        const { count: safeValue, progress, completed, metadata } = next;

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
            newlyUnlocked.push(achievementReads.toUnlockedToast(ach, metadata));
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
};


export const unlockEventAchievement = (userId: number, ach: Achievement, metadata: AchievementMetadata = null): UnlockedAchievementToast | null => {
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

    return saved ? achievementReads.toUnlockedToast(ach, metadata) : null;
};


export const calculateAllAchievementsRarity = () => {
    withTransaction(() => {
        const db = getDbClient();
        const minTimeMinutes = timeRequiredForLevel(RARITY_MIN_LEVEL);

        const eligibleGlobalUsers = db
            .select({ userId: user.id })
            .from(user)
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, user.id),
                eq(userMediaSettings.active, true),
            ))
            .where(eq(user.emailVerified, true))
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
            })
                .from(userMediaSettings)
                .innerJoin(user, eq(userMediaSettings.userId, user.id))
                .where(and(
                    eq(userMediaSettings.active, true),
                    gte(userMediaSettings.timeSpent, minTimeMinutes),
                    eq(user.emailVerified, true),
                ))
                .groupBy(userMediaSettings.mediaType)
                .all()
                .map((row) => [row.mediaType, row.count]),
        );

        const unlockedByAchievement = new Map<number, number>();

        const globalCompletedRows = db
            .select({
                count: count(),
                achievementId: userAchievement.achievementId,
            })
            .from(userAchievement)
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
            })
            .from(userAchievement)
            .innerJoin(achievement, eq(userAchievement.achievementId, achievement.id))
            .innerJoin(user, eq(userAchievement.userId, user.id))
            .innerJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, userAchievement.userId),
                eq(userMediaSettings.mediaType, achievement.mediaType),
                eq(userMediaSettings.active, true),
                gte(userMediaSettings.timeSpent, minTimeMinutes),
            ))
            .where(and(
                eq(userAchievement.completed, true),
                eq(user.emailVerified, true),
            ))
            .groupBy(userAchievement.achievementId)
            .all();

        for (const row of mediaCompletedRows) {
            unlockedByAchievement.set(row.achievementId, row.count);
        }

        const allAchievements = achievementReads.getAllAchievements();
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
    });
};
