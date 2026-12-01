import {paginate} from "@/lib/server/database/pagination";
import {getDbClient} from "@/lib/server/database/async-storage";
import {count, countDistinct, desc, eq, gte, sql} from "drizzle-orm";
import {apiCallRollup, mediaRefreshLog, user} from "@/lib/server/database/schema";


export class AdminMonitoringRepository {
    static async getMediaRefreshDailyCountsByType(days?: number | null) {
        const dateFilter = this._buildMediaRefreshDateFilter(days);

        return getDbClient()
            .select({
                mediaType: mediaRefreshLog.mediaType,
                count: count(mediaRefreshLog.id).as("count"),
                date: sql<string>`date(${mediaRefreshLog.refreshedAt})`.as("date"),
            })
            .from(mediaRefreshLog)
            .where(dateFilter)
            .groupBy(sql`date(${mediaRefreshLog.refreshedAt})`, mediaRefreshLog.mediaType)
            .orderBy(sql`date(${mediaRefreshLog.refreshedAt})`);
    }

    static async getMediaRefreshTopUsers(days: number | null) {
        const dateFilter = this._buildMediaRefreshDateFilter(days);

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
            .limit(8);
    }

    static async getMediaRefreshTotalsByRole() {
        return getDbClient()
            .select({
                role: user.role,
                count: count(mediaRefreshLog.id).as("count"),
                userCount: countDistinct(mediaRefreshLog.userId).as("userCount"),
            })
            .from(mediaRefreshLog)
            .innerJoin(user, eq(user.id, mediaRefreshLog.userId))
            .groupBy(user.role)
            .orderBy(desc(sql`count(${mediaRefreshLog.id})`));
    }

    static async getMediaRefreshTotalsByType() {
        return getDbClient()
            .select({
                mediaType: mediaRefreshLog.mediaType,
                count: count(mediaRefreshLog.id).as("count"),
            })
            .from(mediaRefreshLog)
            .groupBy(mediaRefreshLog.mediaType)
            .orderBy(desc(count(mediaRefreshLog.id)));
    }

    static async getMediaRefreshSummary() {
        const [summary, busiestDay] = await Promise.all([
            getDbClient()
                .select({
                    total: count(mediaRefreshLog.id).as("total"),
                    uniqueUsers: countDistinct(mediaRefreshLog.userId).as("uniqueUsers"),
                    firstRefreshDate: sql<string | null>`min(date(${mediaRefreshLog.refreshedAt}))`.as("firstRefreshDate"),
                })
                .from(mediaRefreshLog)
                .get(),
            getDbClient()
                .select({
                    count: count(mediaRefreshLog.id).as("count"),
                    date: sql<string>`date(${mediaRefreshLog.refreshedAt})`.as("date"),
                })
                .from(mediaRefreshLog)
                .groupBy(sql`date(${mediaRefreshLog.refreshedAt})`)
                .orderBy(desc(sql`count(${mediaRefreshLog.id})`), desc(sql`date(${mediaRefreshLog.refreshedAt})`))
                .limit(1)
                .get(),
        ]);

        return {
            total: Number(summary?.total ?? 0),
            busiestDay: busiestDay?.date ?? "",
            busiestCount: Number(busiestDay?.count ?? 0),
            uniqueUsers: Number(summary?.uniqueUsers ?? 0),
            firstRefreshDate: summary?.firstRefreshDate ?? null,
        };
    }

    static async getRecentMediaRefreshes(page: number) {
        return paginate({
            page,
            maxPerPage: 30,
            defaultPerPage: 12,
            getTotal: async () => {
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
                    .limit(limit);
            },
        });
    }

    static async getApiCallProviders() {
        const rows = await getDbClient()
            .select({ provider: apiCallRollup.provider })
            .from(apiCallRollup)
            .groupBy(apiCallRollup.provider)
            .orderBy(apiCallRollup.provider);

        return rows.map((row) => row.provider);
    }

    static async getApiCallDailyCountsByProvider(days?: number | null) {
        const dateFilter = days
            ? gte(sql`date(${apiCallRollup.bucketStart})`, sql`date('now', ${`-${Math.max(days - 1, 0)} day`})`)
            : undefined;

        return getDbClient()
            .select({
                provider: apiCallRollup.provider,
                count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
                date: sql<string>`date(${apiCallRollup.bucketStart})`.as("date"),
            })
            .from(apiCallRollup)
            .where(dateFilter)
            .groupBy(sql`date(${apiCallRollup.bucketStart})`, apiCallRollup.provider)
            .orderBy(sql`date(${apiCallRollup.bucketStart})`);
    }

    static async getApiCallTotalsByProvider(days?: number | null) {
        const dateFilter = this._buildApiCallMsFilter(days);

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
            .orderBy(desc(sql`sum(${apiCallRollup.total})`));
    }

    static async getApiCallStatusTotals(days?: number | null) {
        const dateFilter = this._buildApiCallMsFilter(days);

        const rows = await getDbClient()
            .select()
            .from(apiCallRollup)
            .where(dateFilter);

        const counts = new Map<string, number>();
        for (const row of rows) {
            for (const [status, value] of Object.entries(row.statusCounts)) {
                counts.set(status, (counts.get(status) ?? 0) + Number(value));
            }
        }

        return Array.from(counts.entries())
            .map(([status, count]) => ({ status: status === "network-error" ? null : status, count }))
            .sort((a, b) => b.count - a.count);
    }

    static async getApiCallSummary(days?: number | null) {
        const dateFilter = this._buildApiCallMsFilter(days);

        const [summary, busiestDay, busiestSecond, busiestMinute] = await Promise.all([
            getDbClient()
                .select({
                    total: sql<number>`coalesce(sum(${apiCallRollup.total}), 0)`.as("total"),
                    failed: sql<number>`coalesce(sum(${apiCallRollup.errors}), 0)`.as("failed"),
                    lastCallAt: sql<string | null>`max(${apiCallRollup.bucketStart})`.as("lastCallAt"),
                    firstCallAt: sql<string | null>`min(${apiCallRollup.bucketStart})`.as("firstCallAt"),
                    avgDurationMs: sql<number>`round(sum(${apiCallRollup.durationMsTotal}) / nullif(sum(${apiCallRollup.total}), 0), 0)`.as("avgDurationMs"),
                })
                .from(apiCallRollup)
                .where(dateFilter)
                .get(),
            getDbClient()
                .select({
                    count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
                    date: sql<string>`date(${apiCallRollup.bucketStart})`.as("date"),
                })
                .from(apiCallRollup)
                .where(dateFilter)
                .groupBy(sql`date(${apiCallRollup.bucketStart})`)
                .orderBy(desc(sql`sum(${apiCallRollup.total})`), desc(sql`date(${apiCallRollup.bucketStart})`))
                .limit(1)
                .get(),
            getDbClient()
                .select({
                    count: sql<number>`max(${apiCallRollup.maxSecondBurst})`.as("count"),
                    bucketStartMs: apiCallRollup.bucketStartMs,
                })
                .from(apiCallRollup)
                .where(dateFilter)
                .groupBy(apiCallRollup.bucketStartMs)
                .orderBy(desc(sql`max(${apiCallRollup.maxSecondBurst})`))
                .limit(1)
                .get(),
            getDbClient()
                .select({
                    count: sql<number>`sum(${apiCallRollup.total})`.as("count"),
                    bucketStartMs: apiCallRollup.bucketStartMs,
                })
                .from(apiCallRollup)
                .where(dateFilter)
                .groupBy(apiCallRollup.bucketStartMs)
                .orderBy(desc(sql`sum(${apiCallRollup.total})`))
                .limit(1)
                .get(),
        ]);

        return {
            total: Number(summary?.total ?? 0),
            busiestDay: busiestDay?.date ?? "",
            failed: Number(summary?.failed ?? 0),
            lastCallAt: summary?.lastCallAt ?? null,
            firstCallAt: summary?.firstCallAt ?? null,
            busiestDayCount: Number(busiestDay?.count ?? 0),
            avgDurationMs: Number(summary?.avgDurationMs ?? 0),
            busiestSecondCount: Number(busiestSecond?.count ?? 0),
            busiestMinuteCount: Number(busiestMinute?.count ?? 0),
            busiestSecond: busiestSecond?.bucketStartMs ? new Date(busiestSecond.bucketStartMs).toISOString() : null,
            busiestMinute: busiestMinute?.bucketStartMs ? new Date(busiestMinute.bucketStartMs).toISOString() : null,
        };
    }

    static async getRecentApiCalls(page: number) {
        return paginate({
            page,
            maxPerPage: 30,
            defaultPerPage: 12,
            getTotal: async () => {
                return getDbClient()
                    .select({ count: count() })
                    .from(apiCallRollup)
                    .get()?.count ?? 0;
            },
            getItems: ({ limit, offset }) => {
                return getDbClient()
                    .select()
                    .from(apiCallRollup)
                    .orderBy(desc(apiCallRollup.bucketStartMs))
                    .offset(offset)
                    .limit(limit);
            },
        });
    }

    private static _buildApiCallMsFilter(days?: number | null) {
        if (!days) return undefined;
        return gte(apiCallRollup.bucketStartMs, Date.now() - (Math.max(days, 1) * 24 * 60 * 60 * 1000));
    }

    private static _buildMediaRefreshDateFilter(days?: number | null) {
        if (!days) return undefined;

        const startOffset = `-${Math.max(days - 1, 0)} day`;
        return gte(sql`date(${mediaRefreshLog.refreshedAt})`, sql`date('now', ${startOffset})`);
    }
}
