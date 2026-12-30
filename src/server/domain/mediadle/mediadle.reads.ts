import {MediaType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {toDateInputValue} from "@/shared/utils/formatting/date";
import {and, asc, count, desc, eq, gt, gte, isNotNull, lt, or, sql} from "drizzle-orm";
import {dailyMediadle, mediadleStats, user, userMediadleProgress} from "@/server/database/schema";


const winRateExpr = sql<number>`CASE
    WHEN ${mediadleStats.totalPlayed} > 0
    THEN (CAST(${mediadleStats.totalWon} AS REAL) / ${mediadleStats.totalPlayed}) * 100
    ELSE 0
END`;


export const userStatsSelection = {
    id: mediadleStats.id,
    winRate: winRateExpr,
    totalWon: mediadleStats.totalWon,
    currentStreak: mediadleStats.streak,
    bestStreak: mediadleStats.bestStreak,
    totalPlayed: mediadleStats.totalPlayed,
    averageAttempts: mediadleStats.averageAttempts,
};


export const getLeaderboard = (currentUserId?: number) => {
    const totalWon = sql<number>`coalesce(${mediadleStats.totalWon}, 0)`;
    const bestStreak = sql<number>`coalesce(${mediadleStats.bestStreak}, 0)`;
    const averageAttempts = sql<number>`coalesce(${mediadleStats.averageAttempts}, 0)`;

    const selection = {
        totalWon,
        bestStreak,
        averageAttempts,
        userId: user.id,
        name: user.name,
        image: user.image,
        winRate: winRateExpr,
        currentStreak: sql<number>`coalesce(${mediadleStats.streak}, 0)`,
    };

    const leaderboardFilter = and(
        eq(mediadleStats.mediaType, MediaType.MOVIES),
        gt(mediadleStats.totalPlayed, 0),
    );

    const topEntries = getDbClient()
        .select(selection)
        .from(mediadleStats)
        .innerJoin(user, eq(mediadleStats.userId, user.id))
        .where(leaderboardFilter)
        .orderBy(desc(totalWon), desc(bestStreak), asc(averageAttempts), asc(user.name))
        .limit(10)
        .all();

    const entries = topEntries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));

    if (!currentUserId) return { entries, currentUserEntry: null };

    const leaderboardEntry = entries.find((entry) => entry.userId === currentUserId);
    if (leaderboardEntry) return { entries, currentUserEntry: leaderboardEntry };

    const currentUserEntry = getDbClient()
        .select(selection)
        .from(mediadleStats)
        .innerJoin(user, eq(mediadleStats.userId, user.id))
        .where(and(leaderboardFilter, eq(user.id, currentUserId)))
        .get();

    if (!currentUserEntry) return { entries, currentUserEntry: null };

    const usersAhead = getDbClient()
        .select({ count: count() })
        .from(mediadleStats)
        .innerJoin(user, eq(mediadleStats.userId, user.id))
        .where(and(
            leaderboardFilter,
            or(
                gt(totalWon, currentUserEntry.totalWon),
                and(eq(totalWon, currentUserEntry.totalWon), gt(bestStreak, currentUserEntry.bestStreak)),
                and(
                    eq(totalWon, currentUserEntry.totalWon),
                    eq(bestStreak, currentUserEntry.bestStreak),
                    lt(averageAttempts, currentUserEntry.averageAttempts),
                ),
                and(
                    eq(totalWon, currentUserEntry.totalWon),
                    eq(bestStreak, currentUserEntry.bestStreak),
                    eq(averageAttempts, currentUserEntry.averageAttempts),
                    lt(user.name, currentUserEntry.name),
                ),
            ),
        ))
        .get();

    return {
        entries,
        currentUserEntry: {
            ...currentUserEntry,
            rank: (usersAhead?.count ?? 0) + 1,
        },
    };
};


export const getTodayMoviedle = () => {
    const today = toDateInputValue(new Date(), { timeZone: "utc" });

    return getDbClient()
        .select()
        .from(dailyMediadle)
        .where(and(eq(dailyMediadle.mediaType, MediaType.MOVIES), gte(dailyMediadle.date, today)))
        .get();
};


export const getUserProgress = (userId: number, mediadleId: number) => {
    return getDbClient()
        .select()
        .from(userMediadleProgress)
        .where(and(eq(userMediadleProgress.userId, userId), eq(userMediadleProgress.dailyMediadleId, mediadleId)))
        .get();
};


export const getUserStats = (userId: number) => {
    return getDbClient()
        .select(userStatsSelection)
        .from(mediadleStats)
        .where(and(eq(mediadleStats.userId, userId), eq(mediadleStats.mediaType, MediaType.MOVIES)))
        .get();
};


export const getUserStatsWithAttempts = (userId: number) => {
    const stats = getUserStats(userId);
    if (!stats) return null;

    const { id: _id, ...publicStats } = stats;

    const rows = getDbClient()
        .select({
            count: count(),
            attempts: userMediadleProgress.attempts,
        }).from(userMediadleProgress)
        .where(and(eq(userMediadleProgress.userId, userId), isNotNull(userMediadleProgress.completionTime)))
        .groupBy(userMediadleProgress.attempts)
        .all();

    const attemptCounts: Record<number, number> = {};
    for (const row of rows) {
        attemptCounts[row.attempts] = row.count;
    }

    return { ...publicStats, attemptCounts };
};
