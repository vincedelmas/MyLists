import {eq} from "drizzle-orm";
import {inactiveAccountDeletion, user} from "@/server/database/schema";
import {describe, expect, it, vi} from "bun:test";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import * as accountMutations from "@/server/domain/account/account.mutations";
import * as inactiveAccountReads from "@/server/domain/account/inactive-account.reads";
import * as inactiveAccountMutations from "@/server/domain/account/inactive-account.mutations";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("inactive account lifecycle", () => {
    const dbContext = setupTestDb();

    it.each([
        { deadline: "expired", offset: "-1 day" },
        { deadline: "less than 30 days away", offset: "+5 days" },
        { deadline: "more than 30 days away", offset: "+40 days" },
    ])("preserves a full grace period when retrying a warning with a deadline $deadline", ({ offset }) => {
        const userId = insertUser({ updatedAt: "2020-01-01 00:00:00" });
        const originalDeadline = dbContext.sqlite.query<{ deadline: string }, [string]>(
            "SELECT datetime('now', ?) AS deadline",
        ).get(offset)!.deadline;
        const lifecycleId = insertLifecycle({
            userId,
            emailRetryCount: 1,
            warningSentAt: null,
            status: "mail_failed",
            lastSeenAt: "2020-01-01 00:00:00",
            deletionScheduledAt: originalDeadline,
        });
        const minimumDeadline = Math.floor(Date.now() / 1000) * 1000 + 30 * 24 * 60 * 60 * 1000;

        const targets = inactiveAccountReads.getWarningTargets(100, 3);
        expect(targets).toHaveLength(1);
        const [target] = targets;
        expect(target.lifecycleId).toBe(lifecycleId);

        // The task sends this deadline in the email before recording its successful delivery.
        inactiveAccountMutations.warningSent({ ...target, warningTokenHash: "retry-token" });

        const deletionTargets = inactiveAccountReads.getDeletionTargets(3);
        for (const deletionTarget of deletionTargets) {
            accountMutations.deleteUserAccount({ ...deletionTarget, type: "inactive" });
        }

        expect(getUser(userId)).toBeDefined();
        expect(deletionTargets).toEqual([]);
        expect(accountMutations.deleteUserAccount({ type: "inactive", userId, lifecycleId, username: target.username })).toBe(false);
        expect(dateFromUTCInput(target.deletionScheduledAt).getTime()).toBeGreaterThanOrEqual(minimumDeadline);
        expect(dateFromUTCInput(target.deletionScheduledAt).getTime()).toBeGreaterThanOrEqual(dateFromUTCInput(originalDeadline).getTime());
        expect(getLifecycle(lifecycleId)).toMatchObject({
            status: "warned",
            deletedAt: null,
            warningTokenHash: "retry-token",
            deletionScheduledAt: target.deletionScheduledAt,
        });
        expect(inactiveAccountReads.getWarningTargets(100, 3)).toEqual([]);
    });

    it("marks a due inactive lifecycle row as deleted", () => {
        const userId = insertUser({ updatedAt: "2024-01-01 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            status: "warned",
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "renamed-user");
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(true);
        expect(lifecycle?.deletedAt).toBeTruthy();
        expect(lifecycle?.lastEmailError).toBeNull();
        expect(lifecycle?.warningTokenHash).toBeNull();
        expect(lifecycle?.status).toBe("deleted");
        expect(lifecycle?.username).toBe("renamed-user");
    });

    it("does not mark as deleted when the user was seen after the lifecycle snapshot", () => {
        const userId = insertUser({ updatedAt: "2024-01-02 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            status: "warned",
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "active-user");
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(false);
        expect(lifecycle?.deletedAt).toBeNull();
        expect(lifecycle?.status).toBe("warned");
    });

    it("does not mark as deleted before the scheduled deletion date", () => {
        const userId = insertUser({ updatedAt: "2024-01-01 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            status: "warned",
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2999-01-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "future-user");
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(false);
        expect(lifecycle?.deletedAt).toBeNull();
        expect(lifecycle?.status).toBe("warned");
    });

    it("does not mark as deleted when the warning email was never sent", () => {
        const userId = insertUser({ updatedAt: "2024-01-01 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            emailRetryCount: 3,
            warningSentAt: null,
            status: "mail_failed",
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "unwarned-user");
        const deletionTargets = inactiveAccountReads.getDeletionTargets(3);
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(false);
        expect(deletionTargets).toEqual([]);
        expect(lifecycle?.deletedAt).toBeNull();
        expect(lifecycle?.status).toBe("mail_failed");
    });

    it("does not mark resurrected lifecycle rows as deleted", () => {
        const userId = insertUser({ updatedAt: "2024-01-01 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            status: "resurrected",
            lastSeenAt: "2024-01-01 00:00:00",
            resurrectedAt: "2024-01-02 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "resurrected-user");
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(false);
        expect(lifecycle?.deletedAt).toBeNull();
        expect(lifecycle?.status).toBe("resurrected");
    });

    it("does not mark already deleted lifecycle rows again", () => {
        const userId = insertUser({ updatedAt: "2024-01-01 00:00:00" });
        const lifecycleId = insertLifecycle({
            userId,
            status: "deleted",
            deletedAt: "2024-02-01 00:00:00",
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const marked = inactiveAccountMutations.markAsDeleted(lifecycleId, userId, "deleted-user");
        const lifecycle = getLifecycle(lifecycleId);

        expect(marked).toBe(false);
        expect(lifecycle?.status).toBe("deleted");
        expect(lifecycle?.deletedAt).toBe("2024-02-01 00:00:00");
    });

    it("deletes users through the mutation only when the inactive lifecycle guard passes", () => {
        const inactiveUserId = insertUser({ id: 42, updatedAt: "2024-01-01 00:00:00" });
        const inactiveLifecycleId = insertLifecycle({
            status: "warned",
            userId: inactiveUserId,
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        const activeAgainUserId = insertUser({ id: 43, updatedAt: "2024-01-02 00:00:00" });
        const activeAgainLifecycleId = insertLifecycle({
            status: "warned",
            userId: activeAgainUserId,
            lastSeenAt: "2024-01-01 00:00:00",
            deletionScheduledAt: "2024-02-01 00:00:00",
        });

        expect(accountMutations.deleteUserAccount({
            type: "inactive",
            userId: inactiveUserId,
            username: "inactive-user",
            lifecycleId: inactiveLifecycleId,
        })).toBe(true);

        expect(accountMutations.deleteUserAccount({
            type: "inactive",
            userId: activeAgainUserId,
            username: "active-again-user",
            lifecycleId: activeAgainLifecycleId,
        })).toBe(false);

        expect(getUser(inactiveUserId)).toBeUndefined();
        expect(getUser(activeAgainUserId)).toBeDefined();
        expect(getLifecycle(inactiveLifecycleId)?.status).toBe("deleted");
        expect(getLifecycle(activeAgainLifecycleId)?.status).toBe("warned");
    });

    function insertUser({ id = 42, updatedAt }: { id?: number; updatedAt: string }) {
        const userId = id;

        dbContext.db.insert(user).values({
            updatedAt,
            id: userId,
            emailVerified: true,
            name: `test-user-${userId}`,
            createdAt: "2020-01-01 00:00:00",
            email: `test-user-${userId}@example.com`,
        }).run();

        return userId;
    }

    function insertLifecycle(values: {
        userId: number;
        lastSeenAt: string;
        deletedAt?: string;
        resurrectedAt?: string;
        emailRetryCount?: number;
        warningSentAt?: string | null;
        deletionScheduledAt: string;
        status: "warned" | "resurrected" | "deleted" | "mail_failed";
    }) {
        const row = dbContext.db
            .insert(inactiveAccountDeletion)
            .values({
                userId: values.userId,
                status: values.status,
                emailRetryCount: values.emailRetryCount,
                username: "test-user",
                deletedAt: values.deletedAt,
                lastSeenAt: values.lastSeenAt,
                lastEmailError: "previous-error",
                resurrectedAt: values.resurrectedAt,
                warningSentAt: values.warningSentAt === undefined ? "2024-01-01 00:00:00" : values.warningSentAt,
                warningTokenHash: `token-hash-${values.userId}`,
                deletionScheduledAt: values.deletionScheduledAt,
            })
            .returning({ id: inactiveAccountDeletion.id })
            .get()!;

        return row.id;
    }

    function getLifecycle(lifecycleId: number) {
        return dbContext.db
            .select()
            .from(inactiveAccountDeletion)
            .where(eq(inactiveAccountDeletion.id, lifecycleId))
            .get();
    }

    function getUser(userId: number) {
        return dbContext.db
            .select()
            .from(user)
            .where(eq(user.id, userId))
            .get();
    }
});
