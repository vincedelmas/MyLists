import {user} from "@/server/database/schema";
import {asc, count, desc, like, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import type {SearchType} from "@/shared/schemas/admin.schema";
import {formatMonthYear} from "@/shared/utils/formatting/date";
import {getMcpConnectedUsers} from "@/server/mcp/mcp.repository";
import {PrivacyType, RatingSystemType} from "@/shared/utils/enums";
import {paginate, resolveSorting} from "@/server/database/pagination";


const getUserStats = () => {
    const res = getDbClient()
        .select({
            totalUsers: count(),
            usersSeenThisMonth: sql<number>`SUM(CASE WHEN datetime(${user.updatedAt}) >= datetime('now', 'start of month') THEN 1 ELSE 0 END)`,
            newUsersThisMonth: sql<number>`SUM(CASE WHEN datetime(${user.createdAt}) >= datetime('now', 'start of month') THEN 1 ELSE 0 END)`,
            scoreRatingUsers: sql<number>`SUM(CASE WHEN ${user.ratingSystem} = ${RatingSystemType.SCORE} THEN 1 ELSE 0 END)`,
            feelingRatingUsers: sql<number>`SUM(CASE WHEN ${user.ratingSystem} = ${RatingSystemType.FEELING} THEN 1 ELSE 0 END)`,
            newUsersPreviousMonth: sql<number>`SUM(CASE WHEN datetime(${user.createdAt}) >= datetime('now', 'start of month', '-1 month') AND datetime(${user.createdAt}) < datetime('now', 'start of month') THEN 1 ELSE 0 END)`,
        })
        .from(user)
        .get();

    return {
        totalUsers: { count: res?.totalUsers || 0 },
        scoreRatingUsers: { count: res?.scoreRatingUsers || 0 },
        feelingRatingUsers: { count: res?.feelingRatingUsers || 0 },
        usersSeenThisMonth: { count: res?.usersSeenThisMonth || 0 },
        newUsers: {
            count: res?.newUsersThisMonth || 0,
            comparedToLastMonth: (res?.newUsersThisMonth || 0) - (res?.newUsersPreviousMonth || 0),
        },
    };
};


const getUsersPerPrivacyValue = () => {
    const privacyValues = Object.values(PrivacyType);

    const result = getDbClient()
        .select({
            count: count(),
            privacy: user.privacy,
        })
        .from(user)
        .groupBy(user.privacy)
        .all();

    return privacyValues.map((privacy) => ({
        privacy,
        count: result.find((r) => r.privacy === privacy)?.count ?? 0,
    }));
};


const getActiveUsers = (limit: number) => {
    return getDbClient()
        .select({
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image,
            privacy: user.privacy,
            updatedAt: user.updatedAt,
            createdAt: user.createdAt,
        })
        .from(user)
        .orderBy(desc(user.updatedAt))
        .limit(limit)
        .all();
};


const getCumUsersPerMonth = () => {
    const results = getDbClient()
        .all<{ month: string; count: number }>(sql`
            WITH monthly_buckets AS (
                SELECT
                    strftime('%Y-%m', ${user.createdAt}) as month,
                    strftime('%Y-%m-01', ${user.createdAt}) as month_start
                FROM ${user}
                WHERE date(${user.createdAt}) <= date('now')
            ),
            monthly_agg AS (
                SELECT
                    month,
                    month_start,
                    COUNT(*) as monthly_count,
                    SUM(COUNT(*)) OVER (ORDER BY month_start ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) as cum_count
                FROM monthly_buckets
                GROUP BY month, month_start
            )
            SELECT
                month,
                cum_count as count
            FROM monthly_agg
            ORDER BY month_start ASC
        `);

    return results.map((row) => ({
        count: Number(row.count),
        month: formatMonthYear(row.month),
    }));
};


export const getUserOverview = () => {
    const mcpConnectedUsers = getMcpConnectedUsers();
    const userStats = getUserStats();
    const recentUsers = getActiveUsers(20);
    const usersPerPrivacy = getUsersPerPrivacyValue();
    const cumulativeUsersPerMonth = getCumUsersPerMonth();

    return {
        ...userStats,
        recentUsers,
        usersPerPrivacy,
        cumulativeUsersPerMonth,
        mcpConnectedUsers: {
            items: mcpConnectedUsers,
            count: mcpConnectedUsers.length,
        },
    };
};


export const getPaginatedUsers = (data: SearchType) => {
    const search = data.search ?? "";
    const sortDesc = data.sortDesc ?? true;

    const allowedSorts = ["id", "name", "createdAt", "updatedAt", "privacy", "showUpdateModal", "role", "emailVerified"] as const;
    const sorting = resolveSorting(data.sorting, allowedSorts, "updatedAt");

    const { items, total, pages } = paginate({
        page: data.page,
        perPage: data.perPage,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(user)
                .where(like(user.name, `%${search}%`))
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getDbClient()
                .select()
                .from(user)
                .offset(offset)
                .limit(limit)
                .orderBy(sortDesc ? desc(user[sorting]) : asc(user[sorting]))
                .where(like(user.name, `%${search}%`))
                .all();
        },
    });

    return { items, total, pages };
};
