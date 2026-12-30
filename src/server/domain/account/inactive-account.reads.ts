import type {SearchType} from "@/shared/schemas/admin.schema";
import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import {inactiveAccountDeletion, user} from "@/server/database/schema";
import {and, asc, count, eq, gte, inArray, isNotNull, isNull, like, lt, lte, notExists, or, sql} from "drizzle-orm";


export const getWarningTargets = (limit: number, maxRetries: number) => {
    const db = getDbClient();
    const warningDueAt = sql<string>`datetime('now', '-2 years', '+30 days')`;

    const retryTargets = db
        .select({
            userId: user.id,
            email: user.email,
            username: user.name,
            lastSeenAt: user.updatedAt,
            lifecycleId: inactiveAccountDeletion.id,
            emailRetryCount: inactiveAccountDeletion.emailRetryCount,
            deletionScheduledAt: sql<string>`MAX(${inactiveAccountDeletion.deletionScheduledAt}, datetime('now', '+30 days'))`,
        })
        .from(inactiveAccountDeletion)
        .innerJoin(user, eq(user.id, inactiveAccountDeletion.userId))
        .where(and(
            eq(user.emailVerified, true),
            lte(user.updatedAt, warningDueAt),
            isNull(inactiveAccountDeletion.warningSentAt),
            eq(inactiveAccountDeletion.status, "mail_failed"),
            lt(inactiveAccountDeletion.emailRetryCount, maxRetries),
        ))
        .orderBy(asc(user.updatedAt))
        .limit(limit)
        .all();

    const newTargets = db
        .select({
            userId: user.id,
            email: user.email,
            username: user.name,
            lastSeenAt: user.updatedAt,
            emailRetryCount: sql<number>`0`,
            lifecycleId: sql<number | null>`NULL`,
            deletionScheduledAt: sql<string>`
                CASE
                    WHEN datetime(${user.updatedAt}, '+2 years') < datetime('now', '+30 days')
                    THEN datetime('now', '+30 days')
                    ELSE datetime(${user.updatedAt}, '+2 years')
                END
            `,
        })
        .from(user)
        .where(and(
            lte(user.updatedAt, warningDueAt),
            eq(user.emailVerified, true),
            notExists(db
                .select({ one: sql`1` })
                .from(inactiveAccountDeletion)
                .where(and(
                    isNull(inactiveAccountDeletion.deletedAt),
                    eq(inactiveAccountDeletion.userId, user.id),
                    isNull(inactiveAccountDeletion.resurrectedAt),
                    inArray(inactiveAccountDeletion.status, ["warned", "mail_failed"]),
                ))),
        ))
        .orderBy(asc(user.updatedAt))
        .limit(limit)
        .all();

    return [...retryTargets, ...newTargets]
        .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt))
        .slice(0, limit);
};


export const findUserIdByTokenHash = (warningTokenHash: string) => {
    return getDbClient()
        .select({ userId: inactiveAccountDeletion.userId })
        .from(inactiveAccountDeletion)
        .where(and(
            eq(inactiveAccountDeletion.status, "warned"),
            eq(inactiveAccountDeletion.warningTokenHash, warningTokenHash),
        ))
        .get()?.userId;
};


export const getDeletionTargets = (maxRetries: number) => {
    return getDbClient()
        .select({
            userId: user.id,
            username: user.name,
            lifecycleId: inactiveAccountDeletion.id,
        })
        .from(inactiveAccountDeletion)
        .innerJoin(user, eq(user.id, inactiveAccountDeletion.userId))
        .where(and(
            or(
                eq(inactiveAccountDeletion.status, "warned"),
                and(eq(inactiveAccountDeletion.status, "mail_failed"), gte(inactiveAccountDeletion.emailRetryCount, maxRetries)),
            ),
            isNull(inactiveAccountDeletion.deletedAt),
            isNull(inactiveAccountDeletion.resurrectedAt),
            isNotNull(inactiveAccountDeletion.warningSentAt),
            lte(user.updatedAt, inactiveAccountDeletion.lastSeenAt),
            lte(inactiveAccountDeletion.deletionScheduledAt, sql<string>`datetime('now')`),
        ))
        .orderBy(asc(inactiveAccountDeletion.deletionScheduledAt))
        .all();
};


export const getAdminOverview = (data: SearchType) => {
    const search = data.search ?? "";
    const searchCondition = search ? like(inactiveAccountDeletion.username, `%${search}%`) : undefined;

    const stats = getDbClient()
        .select({
            warned: sql<number>`SUM(CASE WHEN ${inactiveAccountDeletion.status} = 'warned' THEN 1 ELSE 0 END)`,
            deleted: sql<number>`SUM(CASE WHEN ${inactiveAccountDeletion.status} = 'deleted' THEN 1 ELSE 0 END)`,
            resurrected: sql<number>`SUM(CASE WHEN ${inactiveAccountDeletion.status} = 'resurrected' THEN 1 ELSE 0 END)`,
            retrying: sql<number>`SUM(CASE WHEN ${inactiveAccountDeletion.status} = 'mail_failed' AND ${inactiveAccountDeletion.emailRetryCount} < 3 THEN 1 ELSE 0 END)`,
            mailFailed: sql<number>`SUM(CASE WHEN ${inactiveAccountDeletion.status} = 'mail_failed' AND ${inactiveAccountDeletion.emailRetryCount} >= 3 THEN 1 ELSE 0 END)`,
        })
        .from(inactiveAccountDeletion)
        .get();

    const { items, total } = paginate({
        page: data.page,
        perPage: data.perPage,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(inactiveAccountDeletion)
                .where(searchCondition)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getDbClient()
                .select({
                    status: inactiveAccountDeletion.status,
                    userId: inactiveAccountDeletion.userId,
                    username: inactiveAccountDeletion.username,
                    deletedAt: inactiveAccountDeletion.deletedAt,
                    lastSeenAt: inactiveAccountDeletion.lastSeenAt,
                    resurrectedAt: inactiveAccountDeletion.resurrectedAt,
                    warningSentAt: inactiveAccountDeletion.warningSentAt,
                    lastEmailError: inactiveAccountDeletion.lastEmailError,
                    emailRetryCount: inactiveAccountDeletion.emailRetryCount,
                    deletionScheduledAt: inactiveAccountDeletion.deletionScheduledAt,
                })
                .from(inactiveAccountDeletion)
                .where(searchCondition)
                .orderBy(
                    sql`
                        CASE ${inactiveAccountDeletion.status}
                            WHEN 'warned' THEN 1
                            WHEN 'mail_failed' THEN 2
                            WHEN 'resurrected' THEN 3
                            WHEN 'deleted' THEN 4
                            ELSE 5
                        END
                    `,
                    asc(inactiveAccountDeletion.deletionScheduledAt),
                )
                .limit(limit)
                .offset(offset)
                .all();
        },
    });

    const warned = stats?.warned ?? 0;
    const deleted = stats?.deleted ?? 0;
    const resurrected = stats?.resurrected ?? 0;

    return {
        items,
        total,
        stats: {
            warned,
            deleted,
            resurrected,
            retrying: stats?.retrying ?? 0,
            mailFailed: stats?.mailFailed ?? 0,
            resurrectionRate: warned + resurrected + deleted > 0 ? resurrected / (warned + resurrected + deleted) : 0,
        },
    };
};
