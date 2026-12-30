import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import type {AdminStatsRange} from "@/shared/schemas/admin.schema";
import {count, countDistinct, desc, eq, gte, sql} from "drizzle-orm";
import {apiCallRollup, mediaRefreshLog, user} from "@/server/database/schema";


export const ADMIN_STATS_RANGE_DAYS: Record<NonNullable<AdminStatsRange["range"]>, number | null> = {
    "24h": 1,
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "1y": 365,
    all: null,
};


const buildApiCallMsFilter = (days?: number | null) => {
    if (!days) return undefined;
    return gte(apiCallRollup.bucketStartMs, Date.now() - (Math.max(days, 1) * 24 * 60 * 60 * 1000));
};


const buildMediaRefreshDateFilter = (days?: number | null) => {
    if (!days) return undefined;

    const startOffset = `-${Math.max(days - 1, 0)} day`;
    return gte(mediaRefreshLog.refreshedAt, sql`date('now', ${startOffset})`);
};


export const buildDailySeriesWindow = <TKey extends string, TDatum>({
    today,
    dailyRange,
    dailyDays,
    firstDayMs,
    total,
    keys,
    countsMap,
    createDatum,
}: {
    today: Date;
    total: number;
    dailyRange: string;
    dailyDays: number | null;
    firstDayMs: number | null;
    keys: readonly TKey[];
    countsMap: Map<string, number>;
    createDatum: (date: string, key: TKey, count: number) => TDatum;
}) => {
    const dayMs = 24 * 60 * 60 * 1000;
    const activeDays = firstDayMs !== null ? Math.max(1, Math.floor((today.getTime() - firstDayMs) / dayMs) + 1) : 0;
    const avgPerDay = total && activeDays ? Math.round((total / activeDays) * 10) / 10 : 0;
    const startDate = dailyRange === "all"
        ? (firstDayMs !== null ? new Date(firstDayMs) : null)
        : new Date(today.getTime() - ((dailyDays ?? 1) - 1) * dayMs);

    if (!startDate) return { data: [] as TDatum[], dayCount: 0, avgPerDay };

    const dayCount = Math.max(1, Math.floor((today.getTime() - startDate.getTime()) / dayMs) + 1);
    const data = Array.from({ length: dayCount }, (_value, idx) => {
        const date = new Date(startDate);
        date.setUTCDate(startDate.getUTCDate() + idx);
        const dateKey = date.toISOString().slice(0, 10);

        return keys.map((key) => createDatum(dateKey, key, countsMap.get(`${dateKey}|${key}`) ?? 0));
    }).flat();

    return { data, dayCount, avgPerDay };
};


const getMediaRefreshDailyCountsByType = (days?: number | null) => {
    const dateFilter = buildMediaRefreshDateFilter(days);
    const dayExpr = sql<string>`substr(${mediaRefreshLog.refreshedAt}, 1, 10)`;

    return getDbClient()
        .select({
            mediaType: mediaRefreshLog.mediaType,
            count: count(mediaRefreshLog.id).as("count"),
            date: dayExpr.as("date"),
        })
        .from(mediaRefreshLog)
        .where(dateFilter)
        .groupBy(dayExpr, mediaRefreshLog.mediaType)
        .orderBy(dayExpr)
        .all();
};


const getMediaRefreshTopUsers = (days: number | null) => {
    const dateFilter = buildMediaRefreshDateFilter(days);

    return getDbClient()
        .select({
            name: user.name,
            role: user.role,
            userId: mediaRefreshLog.userId,
            count: count(mediaRefreshLog.id).as("count"),
        })
        .from(mediaRefreshLog)
        .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
        .where(dateFilter)
        .groupBy(mediaRefreshLog.userId, user.name, user.role)
        .orderBy(desc(count(mediaRefreshLog.id).as("count")))
        .limit(8)
        .all();
};


const getMediaRefreshTotalsByRole = () => {
    return getDbClient()
        .select({
            role: user.role,
            count: count(mediaRefreshLog.id).as("count"),
            userCount: countDistinct(mediaRefreshLog.userId).as("userCount"),
        })
        .from(mediaRefreshLog)
        .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
        .groupBy(user.role)
        .orderBy(desc(sql`count(${mediaRefreshLog.id})`))
        .all();
};


const getMediaRefreshTotalsByType = () => {
    return getDbClient()
        .select({
            mediaType: mediaRefreshLog.mediaType,
            count: count(mediaRefreshLog.id).as("count"),
        })
        .from(mediaRefreshLog)
        .groupBy(mediaRefreshLog.mediaType)
        .orderBy(desc(count(mediaRefreshLog.id)))
        .all();
};


const getMediaRefreshSummary = () => {
    const db = getDbClient();
    const dayExpr = sql<string>`substr(${mediaRefreshLog.refreshedAt}, 1, 10)`;
    const dailyRows = db
        .select({
            date: dayExpr.as("date"),
            count: count().as("count"),
        })
        .from(mediaRefreshLog)
        .groupBy(dayExpr)
        .all();

    const userRow = db
        .select({
            uniqueUsers: countDistinct(mediaRefreshLog.userId).as("uniqueUsers"),
        })
        .from(mediaRefreshLog)
        .get();

    let total = 0;
    let busiestDay = "";
    let busiestCount = 0;
    let firstRefreshDate: string | null = null;

    for (const row of dailyRows) {
        const c = Number(row.count);
        total += c;
        if (firstRefreshDate === null || row.date < firstRefreshDate) {
            firstRefreshDate = row.date;
        }
        if (c > busiestCount || (c === busiestCount && row.date > busiestDay)) {
            busiestCount = c;
            busiestDay = row.date;
        }
    }

    return {
        total,
        busiestDay,
        busiestCount,
        firstRefreshDate,
        uniqueUsers: Number(userRow?.uniqueUsers ?? 0),
    };
};


const getRecentMediaRefreshes = (page: number) => {
    return paginate({
        page,
        maxPerPage: 30,
        defaultPerPage: 12,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(mediaRefreshLog)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getDbClient()
                .select({
                    name: user.name,
                    role: user.role,
                    apiId: mediaRefreshLog.apiId,
                    userId: mediaRefreshLog.userId,
                    mediaType: mediaRefreshLog.mediaType,
                    refreshedAt: mediaRefreshLog.refreshedAt,
                })
                .from(mediaRefreshLog)
                .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
                .orderBy(desc(mediaRefreshLog.refreshedAt))
                .offset(offset)
                .limit(limit)
                .all();
        },
    });
};


export const getMediaRefreshStats = ({ dailyRange = "30d", topRange = "all", recentPage = 1 }: AdminStatsRange = {}) => {
    const mediaTypes = ALL_MEDIA_TYPES;
    const topDays = ADMIN_STATS_RANGE_DAYS[topRange];
    const dailyDays = ADMIN_STATS_RANGE_DAYS[dailyRange];
    const today = new Date(new Date().setUTCHours(0, 0, 0, 0));

    const dailyByType = getMediaRefreshDailyCountsByType(dailyDays);
    const topUsers = getMediaRefreshTopUsers(topDays);
    const totalsByRole = getMediaRefreshTotalsByRole();
    const totalsByType = getMediaRefreshTotalsByType();
    const summary = getMediaRefreshSummary();
    const recentRefreshes = getRecentMediaRefreshes(recentPage);

    const countsByKey = new Map(dailyByType.map((row) => [`${row.date}|${row.mediaType}`, Number(row.count)]));
    const firstRefreshDayMs = summary.firstRefreshDate ? new Date(`${summary.firstRefreshDate}T00:00:00.000Z`).getTime() : null;
    const dailySeries = buildDailySeriesWindow({
        today,
        dailyDays,
        dailyRange,
        keys: mediaTypes,
        countsMap: countsByKey,
        total: summary.total,
        firstDayMs: firstRefreshDayMs,
        createDatum: (date, mediaType, count) => ({ date, mediaType, count }),
    });

    const normalizedTotalsByType = mediaTypes
        .map((mediaType) => ({
            mediaType,
            count: Number(totalsByType.find((row) => row.mediaType === mediaType)?.count ?? 0),
        }))
        .filter((row) => row.count > 0)
        .sort((a, b) => b.count - a.count);

    return {
        topRange,
        topUsers,
        dailyRange,
        totalsByRole,
        recentRefreshes,
        daily: dailySeries.data,
        totalsByType: normalizedTotalsByType,
        summary: {
            total: summary.total,
            busiestDay: summary.busiestDay,
            uniqueUsers: summary.uniqueUsers,
            busiestCount: summary.busiestCount,
            avgPerDay: dailySeries.avgPerDay,
        },
    };
};


export const getApiCallProviders = () => {
    const rows = getDbClient()
        .select({ provider: apiCallRollup.provider })
        .from(apiCallRollup)
        .groupBy(apiCallRollup.provider)
        .orderBy(apiCallRollup.provider)
        .all();

    return rows.map((row) => row.provider);
};


export const getApiCallDailyCountsByProvider = (days?: number | null) => {
    const dayExpr = sql<string>`substr(${apiCallRollup.bucketStart}, 1, 10)`;
    const dateFilter = days
        ? gte(apiCallRollup.bucketStart, sql`date('now', ${`-${Math.max(days - 1, 0)} day`})`)
        : undefined;

    return getDbClient()
        .select({
            provider: apiCallRollup.provider,
            count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
            date: dayExpr.as("date"),
        })
        .from(apiCallRollup)
        .where(dateFilter)
        .groupBy(dayExpr, apiCallRollup.provider)
        .orderBy(dayExpr)
        .all();
};


export const getApiCallTotalsByProvider = (days?: number | null) => {
    const dateFilter = buildApiCallMsFilter(days);

    return getDbClient()
        .select({
            provider: apiCallRollup.provider,
            count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
            errors: sql<number>`sum(${apiCallRollup.errors})`.as("errors"),
            avgDurationMs: sql<number>`round(sum(${apiCallRollup.durationMsTotal}) / nullif(sum(${apiCallRollup.total}), 0), 0)`.as("avgDurationMs"),
        })
        .from(apiCallRollup)
        .where(dateFilter)
        .groupBy(apiCallRollup.provider)
        .orderBy(desc(sql`sum(${apiCallRollup.total})`))
        .all();
};


export const getApiCallSummary = () => {
    const dayExpr = sql<string>`substr(${apiCallRollup.bucketStart}, 1, 10)`;
    const dailyRows = getDbClient()
        .select({
            date: dayExpr.as("date"),
            total: sql<number>`sum(${apiCallRollup.total})`.as("total"),
            failed: sql<number>`sum(${apiCallRollup.errors})`.as("failed"),
            durationMsTotal: sql<number>`sum(${apiCallRollup.durationMsTotal})`.as("durationMsTotal"),
            firstCallAt: sql<string>`min(${apiCallRollup.bucketStart})`.as("firstCallAt"),
        })
        .from(apiCallRollup)
        .groupBy(dayExpr)
        .all();

    let total = 0;
    let failed = 0;
    let busiestDay = "";
    let durationMsTotal = 0;
    let busiestDayCount = 0;
    let firstCallAt: string | null = null;

    for (const row of dailyRows) {
        const dayTotal = Number(row.total);
        total += dayTotal;

        failed += Number(row.failed);
        durationMsTotal += Number(row.durationMsTotal);

        if (firstCallAt === null || row.firstCallAt < firstCallAt) {
            firstCallAt = row.firstCallAt;
        }

        if (dayTotal > busiestDayCount || (dayTotal === busiestDayCount && row.date > busiestDay)) {
            busiestDayCount = dayTotal;
            busiestDay = row.date;
        }
    }

    return {
        total,
        failed,
        busiestDay,
        firstCallAt,
        busiestDayCount,
        avgDurationMs: total > 0 ? Math.trunc(durationMsTotal / total) : 0,
    };
};
