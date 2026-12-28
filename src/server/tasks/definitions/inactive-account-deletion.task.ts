import * as z from "zod";
import {serverEnv} from "@/server/env";
import {randomBytes} from "node:crypto";
import {makeSignature} from "better-auth/crypto";
import {getContainer} from "@/server/core/container";
import {defineTask} from "@/server/tasks/define-task";
import {sendEmail} from "@/server/core/mail/mail-sender";
import {formatDate} from "@/shared/utils/formatting/date";
import * as inactiveAccountReads from "@/server/domain/account/inactive-account.reads";
import * as inactiveAccountMutations from "@/server/domain/account/inactive-account.mutations";


export const inactiveAccountDeletionTask = defineTask({
    name: "inactive-account-deletion" as const,
    description: "Warn and delete accounts inactive for 2 years",
    inputSchema: z.object({
        maxEmailsPerRun: z.coerce.number().int().min(1).max(500).default(100).describe("Maximum warning emails to send per run"),
    }),
    handler: async (ctx, input) => {
        if (!serverEnv.ADMIN_MAIL_USERNAME || !serverEnv.ADMIN_MAIL_PASSWORD) {
            ctx.metric("mail.skipped", 1);
            ctx.warn("Skipping inactive-account deletion because warning emails are not configured.");
            return;
        }

        const container = getContainer();
        const accountService = container.services.account;

        await ctx.step("mark-resurrected-users", async () => {
            const resurrectedCount = inactiveAccountMutations.markResurrectedUsers();
            ctx.metric("accounts.resurrected", resurrectedCount);
        });

        await ctx.step("send-warning-emails", async () => {
            const targets = inactiveAccountReads.getWarningTargets(input.maxEmailsPerRun, 3);
            ctx.metric("accounts.warning.targets", targets.length);

            for (const target of targets) {
                const token = randomBytes(32).toString("hex");
                const warningTokenHash = await makeSignature(token, serverEnv.BETTER_AUTH_SECRET);

                try {
                    await sendEmail({
                        to: target.email,
                        username: target.username,
                        template: "inactiveAccountDeletion",
                        deletionDate: formatDate(target.deletionScheduledAt),
                        subject: "MyLists - Keep your account before it is deleted",
                        link: `${serverEnv.VITE_BASE_URL}/reactivate-account?token=${token}`,
                    });

                    inactiveAccountMutations.warningSent({
                        warningTokenHash,
                        userId: target.userId,
                        username: target.username,
                        lastSeenAt: target.lastSeenAt,
                        lifecycleId: target.lifecycleId,
                        deletionScheduledAt: target.deletionScheduledAt,
                    });

                    ctx.increment("accounts.warning.sent");
                }
                catch (err) {
                    const errorMessage = err instanceof Error ? err.message : String(err);

                    inactiveAccountMutations.warningFailed({
                        errorMessage,
                        userId: target.userId,
                        username: target.username,
                        lastSeenAt: target.lastSeenAt,
                        lifecycleId: target.lifecycleId,
                        deletionScheduledAt: target.deletionScheduledAt,
                    });

                    ctx.increment("accounts.warning.failed");
                    ctx.warn("Failed to send inactive account warning", {
                        error: errorMessage,
                        userId: target.userId,
                        attempt: target.emailRetryCount + 1,
                    });
                }
            }
        });

        await ctx.step("delete-due-accounts", async () => {
            const targets = inactiveAccountReads.getDeletionTargets(3);
            ctx.metric("accounts.deletion.targets", targets.length);

            for (const target of targets) {
                const deleted = accountService.deleteUserAccount({
                    type: "inactive",
                    userId: target.userId,
                    username: target.username,
                    lifecycleId: target.lifecycleId,
                });

                if (deleted) ctx.increment("accounts.deleted");
            }
        });
    },
});
