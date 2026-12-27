import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import {count, countDistinct, desc, eq, gte, sql} from "drizzle-orm";
import {apiCallRollup, mediaRefreshLog, user} from "@/server/database/schema";


export class AdminMonitoringRepository {
    static getMediaRefreshDailyCountsByType(days?: number | null) {
        const dateFilter = this._buildMediaRefreshDateFilter(days);
        const dayExpr = sql<string>`substr(${mediaRefreshLog.refreshedAt}, 1, 10)`;

        return getDbClient()
            .select({
                mediaType: mediaRefreshLog.mediaType,
                count: count(mediaRefreshLog.id).as("count"),
                date: dayExpr.as("date"),
            }).from(mediaRefreshLog)
            .where(dateFilter)
            .groupBy(dayExpr, mediaRefreshLog.mediaType)
            .orderBy(dayExpr)
            .all();
    }

    static getMediaRefreshTopUsers(days: number | null) {
        const dateFilter = this._buildMediaRefreshDateFilter(days);

        return getDbClient()
            .select({
                name: user.name,
                role: user.role,
                userId: mediaRefreshLog.userId,
                count: count(mediaRefreshLog.id).as("count"),
            }).from(mediaRefreshLog)
            .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
            .where(dateFilter)
            .groupBy(mediaRefreshLog.userId, user.name, user.role)
            .orderBy(desc(count(mediaRefreshLog.id).as("count")))
            .limit(8)
            .all();
    }

    static getMediaRefreshTotalsByRole() {
        return getDbClient()
            .select({
                role: user.role,
                count: count(mediaRefreshLog.id).as("count"),
                userCount: countDistinct(mediaRefreshLog.userId).as("userCount"),
            }).from(mediaRefreshLog)
            .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
            .groupBy(user.role)
            .orderBy(desc(sql`count(${mediaRefreshLog.id})`))
            .all();
    }

    static getMediaRefreshTotalsByType() {
        return getDbClient()
            .select({
                mediaType: mediaRefreshLog.mediaType,
                count: count(mediaRefreshLog.id).as("count"),
            }).from(mediaRefreshLog)
            .groupBy(mediaRefreshLog.mediaType)
            .orderBy(desc(count(mediaRefreshLog.id)))
            .all();
    }

    static getMediaRefreshSummary() {
        const db = getDbClient();
        const dayExpr = sql<string>`substr(${mediaRefreshLog.refreshedAt}, 1, 10)`;
        const dailyRows = db
            .select({
                date: dayExpr.as("date"),
                count: count().as("count"),
            }).from(mediaRefreshLog)
            .groupBy(dayExpr)
            .all();

        const userRow = db
            .select({
                uniqueUsers: countDistinct(mediaRefreshLog.userId).as("uniqueUsers"),
            }).from(mediaRefreshLog)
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
    }

    static getRecentMediaRefreshes(page: number) {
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
    }

    static getApiCallProviders() {
        const rows = getDbClient()
            .select({ provider: apiCallRollup.provider })
            .from(apiCallRollup)
            .groupBy(apiCallRollup.provider)
            .orderBy(apiCallRollup.provider)
            .all();

        return rows.map((row) => row.provider);
    }

    static getApiCallDailyCountsByProvider(days?: number | null) {
        const dayExpr = sql<string>`substr(${apiCallRollup.bucketStart}, 1, 10)`;
        const dateFilter = days
            ? gte(apiCallRollup.bucketStart, sql`date('now', ${`-${Math.max(days - 1, 0)} day`})`)
            : undefined;

        return getDbClient()
            .select({
                provider: apiCallRollup.provider,
                count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
                date: dayExpr.as("date"),
            }).from(apiCallRollup)
            .where(dateFilter)
            .groupBy(dayExpr, apiCallRollup.provider)
            .orderBy(dayExpr)
            .all();
    }

    static getApiCallTotalsByProvider(days?: number | null) {
        const dateFilter = this._buildApiCallMsFilter(days);

        return getDbClient()
            .select({
                provider: apiCallRollup.provider,
                count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
                errors: sql<number>`sum(${apiCallRollup.errors})`.as("errors"),
                avgDurationMs: sql<number>`round(sum(${apiCallRollup.durationMsTotal}) / nullif(sum(${apiCallRollup.total}), 0), 0)`.as("avgDurationMs"),
            }).from(apiCallRollup)
            .where(dateFilter)
            .groupBy(apiCallRollup.provider)
            .orderBy(desc(sql`sum(${apiCallRollup.total})`))
            .all();
    }

    static getApiCallSummary() {
        const dayExpr = sql<string>`substr(${apiCallRollup.bucketStart}, 1, 10)`;
        const dailyRows = getDbClient()
            .select({
                date: dayExpr.as("date"),
                total: sql<number>`sum(${apiCallRollup.total})`.as("total"),
                failed: sql<number>`sum(${apiCallRollup.errors})`.as("failed"),
                durationMsTotal: sql<number>`sum(${apiCallRollup.durationMsTotal})`.as("durationMsTotal"),
                firstCallAt: sql<string>`min(${apiCallRollup.bucketStart})`.as("firstCallAt"),
            }).from(apiCallRollup)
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
    }

    private static _buildApiCallMsFilter(days?: number | null) {
        if (!days) return undefined;
        return gte(apiCallRollup.bucketStartMs, Date.now() - (Math.max(days, 1) * 24 * 60 * 60 * 1000));
    }

    private static _buildMediaRefreshDateFilter(days?: number | null) {
        if (!days) return undefined;

        const startOffset = `-${Math.max(days - 1, 0)} day`;
        return gte(mediaRefreshLog.refreshedAt, sql`date('now', ${startOffset})`);
    }
}
