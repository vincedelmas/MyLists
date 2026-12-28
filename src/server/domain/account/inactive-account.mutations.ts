import {and, eq, exists, gt, inArray, isNotNull, isNull, lte, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {inactiveAccountDeletion, user} from "@/server/database/schema";
import type {WarningFailedPayload, WarningSentPayload} from "@/shared/types/inactive.types";


export const warningSent = (payload: WarningSentPayload) => {
    const values = {
        lastEmailError: null,
        status: "warned" as const,
        updatedAt: sql`datetime('now')`,
        warningSentAt: sql`datetime('now')`,
        lastEmailAttemptAt: sql`datetime('now')`,
        warningTokenHash: payload.warningTokenHash,
        deletionScheduledAt: payload.deletionScheduledAt,
    };

    if (payload.lifecycleId) {
        getDbClient()
            .update(inactiveAccountDeletion)
            .set(values)
            .where(eq(inactiveAccountDeletion.id, payload.lifecycleId))
            .run();
        return;
    }

    getDbClient()
        .insert(inactiveAccountDeletion)
        .values({
            ...values,
            emailRetryCount: 0,
            userId: payload.userId,
            username: payload.username,
            lastSeenAt: payload.lastSeenAt,
        })
        .run();
};


export const warningFailed = (payload: WarningFailedPayload) => {
    const safeMessage = payload.errorMessage.slice(0, 500);

    if (payload.lifecycleId) {
        getDbClient()
            .update(inactiveAccountDeletion)
            .set({
                status: "mail_failed",
                lastEmailError: safeMessage,
                updatedAt: sql`datetime('now')`,
                lastEmailAttemptAt: sql`datetime('now')`,
                emailRetryCount: sql`${inactiveAccountDeletion.emailRetryCount} + 1`,
            })
            .where(eq(inactiveAccountDeletion.id, payload.lifecycleId))
            .run();
        return;
    }

    getDbClient()
        .insert(inactiveAccountDeletion)
        .values({
            emailRetryCount: 1,
            status: "mail_failed",
            userId: payload.userId,
            username: payload.username,
            lastEmailError: safeMessage,
            lastSeenAt: payload.lastSeenAt,
            lastEmailAttemptAt: sql`datetime('now')`,
            deletionScheduledAt: payload.deletionScheduledAt,
        })
        .run();
};


export const markResurrectedUsers = () => {
    const db = getDbClient();

    const rows = db
        .update(inactiveAccountDeletion)
        .set({
            status: "resurrected",
            warningTokenHash: null,
            updatedAt: sql`datetime('now')`,
            resurrectedAt: sql`datetime('now')`,
        })
        .where(and(
            isNull(inactiveAccountDeletion.deletedAt),
            isNull(inactiveAccountDeletion.resurrectedAt),
            inArray(inactiveAccountDeletion.status, ["warned", "mail_failed"]),
            exists(db
                .select({ one: sql`1` })
                .from(user)
                .where(and(
                    eq(user.id, inactiveAccountDeletion.userId),
                    gt(user.updatedAt, inactiveAccountDeletion.lastSeenAt),
                ))),
        ))
        .returning({ id: inactiveAccountDeletion.id })
        .all();

    return rows.length;
};


export const markAsDeleted = (lifecycleId: number, userId: number, username: string) => {
    const db = getDbClient();

    const rows = db
        .update(inactiveAccountDeletion)
        .set({
            username,
            status: "deleted",
            lastEmailError: null,
            warningTokenHash: null,
            deletedAt: sql`datetime('now')`,
            updatedAt: sql`datetime('now')`,
        })
        .where(and(
            isNull(inactiveAccountDeletion.deletedAt),
            eq(inactiveAccountDeletion.userId, userId),
            eq(inactiveAccountDeletion.id, lifecycleId),
            isNull(inactiveAccountDeletion.resurrectedAt),
            isNotNull(inactiveAccountDeletion.warningSentAt),
            inArray(inactiveAccountDeletion.status, ["warned", "mail_failed"]),
            lte(inactiveAccountDeletion.deletionScheduledAt, sql<string>`datetime('now')`),
            exists(db
                .select({ one: sql`1` })
                .from(user)
                .where(and(
                    eq(user.id, userId),
                    lte(user.updatedAt, inactiveAccountDeletion.lastSeenAt),
                ))),
        ))
        .returning({ id: inactiveAccountDeletion.id })
        .all();

    return rows.length > 0;
};


export const deleteRowsForUser = (userId: number) => {
    getDbClient()
        .delete(inactiveAccountDeletion)
        .where(eq(inactiveAccountDeletion.userId, userId))
        .run();
};
