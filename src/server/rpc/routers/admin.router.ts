import * as z from "zod";
import {auth} from "@/server/core/auth/auth";
import {makeSignature} from "better-auth/crypto";
import {runTask} from "@/server/tasks/task-runner";
import {RateLimiterRes} from "rate-limiter-flexible";
import {deleteCookie, setCookie} from "@orpc/server/helpers";
import {createRateLimiter} from "@/server/core/cache/rate-limiter";
import * as importReads from "@/server/domain/imports/import.reads";
import * as adminService from "@/server/domain/admin/admin.service";
import {importJobItemsSchema} from "@/shared/schemas/imports.schema";
import {getAllTasksMetadata, getTask} from "@/server/tasks/registry";
import * as taskHistoryReads from "@/server/tasks/task-history.reads";
import * as adminUsersReads from "@/server/domain/admin/admin-users.reads";
import {adminProcedure, adminTokenProcedure} from "@/server/rpc/procedures";
import * as adminCoversReads from "@/server/domain/admin/admin-covers.reads";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import * as taskHistoryMutations from "@/server/tasks/task-history.mutations";
import * as adminAnalyticsReads from "@/server/domain/admin/admin-analytics.reads";
import * as adminUsersMutations from "@/server/domain/admin/admin-users.mutations";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import * as adminMonitoringReads from "@/server/domain/admin/admin-monitoring.reads";
import * as yearRecapMutations from "@/server/domain/year-recap/year-recap.mutations";
import * as inactiveAccountReads from "@/server/domain/account/inactive-account.reads";
import * as adminBookCurationReads from "@/server/domain/admin/admin-book-curation.reads";
import {listAdminLogFiles, readAdminLogFile} from "@/server/domain/admin/admin-logs-reader";
import * as adminBookCurationMutations from "@/server/domain/admin/admin-book-curation.mutations";
import {mediaCoverUpdateSchema, simpleSearchSchema, strictIdSchema} from "@/shared/schemas/common.schema";
import {clearAdminCookie, isAdminAuthenticated, setAdminCookie, verifyAdminPassword} from "@/server/core/auth/admin-auth";
import {
    adminDeleteArchivedTaskSchema,
    adminMergeAuthorsSchema,
    adminMergeBooksSchema,
    adminPostUpdateUserSchema,
    adminSearchSchema,
    adminStatsRangeSchema,
    adminTriggerTaskSchema,
    adminUpdateYearRecapReleaseSchema,
} from "@/shared/schemas/admin.schema";


let adminAuthRateLimiter: ReturnType<typeof createRateLimiter> | undefined;


export const adminRouter = {
    checkAuth: adminProcedure.handler(({ context: { reqHeaders, currentUser } }) => {
        return isAdminAuthenticated(reqHeaders, currentUser.id, currentUser.sessionId);
    }),

    authenticate: adminProcedure
        .input(z.object({ password: z.string() }))
        .handler(async ({ input: { password }, context: { currentUser, resHeaders } }) => {
            const limiter = (adminAuthRateLimiter ??= createRateLimiter({ points: 5, duration: 15 * 60, keyPrefix: "admin-auth" }));

            try {
                await limiter.consume(String(currentUser.id));
            }
            catch (error) {
                if (!(error instanceof RateLimiterRes)) throw error;
                return {
                    success: false,
                    message: "Too many attempts. Please try again later.",
                };
            }

            if (!verifyAdminPassword(password)) {
                return {
                    success: false,
                    message: "Invalid Password",
                };
            }

            await limiter.delete(String(currentUser.id));
            await setAdminCookie(resHeaders, currentUser.id, currentUser.sessionId);

            return { success: true };
        }),

    getOverview: adminTokenProcedure.handler(() => {
        return adminUsersReads.getUserOverview();
    }),

    getMediaOverview: adminTokenProcedure.handler(() => {
        return adminAnalyticsReads.getMediaOverview();
    }),

    getListsOverview: adminTokenProcedure.handler(() => {
        return adminAnalyticsReads.getListsOverview();
    }),

    getLists: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return adminAnalyticsReads.getPaginatedLists(input);
        }),

    getUsers: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return adminUsersReads.getPaginatedUsers(input);
        }),

    updateUser: adminTokenProcedure
        .input(adminPostUpdateUserSchema)
        .handler(({ input: { userId, payload } }) => {
            return adminUsersMutations.updateUser(userId, payload);
        }),

    impersonateUser: adminTokenProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id: userId }, context: { resHeaders }, errors }) => {
            const ctx = await auth.$context;
            const { dontRememberToken, sessionData, sessionToken } = ctx.authCookies;

            const impersonationMaxAgeSeconds = 10 * 60;
            const targetUser = await ctx.internalAdapter.findUserById(String(userId));
            if (!targetUser) throw errors.BAD_REQUEST({ message: "User not found" });

            const newSession = await ctx.internalAdapter.createSession(
                targetUser.id,
                true,
                { expiresAt: new Date(Date.now() + (impersonationMaxAgeSeconds * 1000)) },
                true,
            );
            if (!newSession) throw errors.BAD_REQUEST({ message: "Failed to create session" });

            clearAdminCookie(resHeaders);

            deleteCookie(resHeaders, sessionData.name, {
                path: sessionData.attributes.path,
                secure: sessionData.attributes.secure,
                domain: sessionData.attributes.domain,
            });

            const toSameSite = (value: typeof sessionToken.attributes.sameSite) =>
                typeof value === "string" ? value.toLowerCase() as "lax" | "strict" | "none" : value;

            const signature = await makeSignature(newSession.token, ctx.secret);
            setCookie(resHeaders, sessionToken.name, `${newSession.token}.${signature}`, {
                encode: encodeURIComponent,
                maxAge: impersonationMaxAgeSeconds,
                domain: sessionToken.attributes.domain,
                secure: sessionToken.attributes.secure,
                path: sessionToken.attributes.path ?? "/",
                httpOnly: sessionToken.attributes.httpOnly ?? true,
                sameSite: toSameSite(sessionToken.attributes.sameSite) ?? "lax",
            });

            // Prevent Better Auth's sliding refresh from extending 10-minute impersonation session to 7 days
            const dontRememberSignature = await makeSignature("true", ctx.secret);
            setCookie(resHeaders, dontRememberToken.name, `true.${dontRememberSignature}`, {
                encode: encodeURIComponent,
                maxAge: impersonationMaxAgeSeconds,
                domain: dontRememberToken.attributes.domain,
                secure: dontRememberToken.attributes.secure,
                path: dontRememberToken.attributes.path ?? "/",
                httpOnly: dontRememberToken.attributes.httpOnly ?? true,
                sameSite: toSameSite(dontRememberToken.attributes.sameSite) ?? "lax",
            });
        }),

    getInactiveAccountDeletions: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return inactiveAccountReads.getAdminOverview(input);
        }),

    getYearRecapReleases: adminTokenProcedure.handler(() => {
        return yearRecapReads.getReleases();
    }),

    updateYearRecapRelease: adminTokenProcedure
        .input(adminUpdateYearRecapReleaseSchema)
        .handler(({ input: { year, mode } }) => {
            return yearRecapMutations.updateReleaseMode(year, mode);
        }),

    getTasks: adminTokenProcedure.handler(() => getAllTasksMetadata()),

    triggerTask: adminTokenProcedure
        .input(adminTriggerTaskSchema)
        .handler(async ({ input: { taskName, input }, errors }) => {
            const task = getTask(taskName);
            if (!task) throw errors.BAD_REQUEST({ message: `Task ${taskName} not found.` });

            const parsed = task.inputSchema.safeParse(input);
            if (!parsed.success) {
                const issue = parsed.error.issues[0];
                const path = issue.path.length ? `${issue.path.join(".")}: ` : "";
                throw errors.BAD_REQUEST({ message: `${path}${issue.message}` });
            }

            await runTask({
                taskName: task.name,
                input: parsed.data as any,
                triggeredBy: "dashboard",
            });
        }),

    getArchivedTasks: adminTokenProcedure.handler(() => {
        return taskHistoryReads.getArchivedTasks();
    }),

    deleteArchivedTask: adminTokenProcedure
        .input(adminDeleteArchivedTaskSchema)
        .handler(({ input: { taskId } }) => {
            return taskHistoryMutations.deleteArchivedTask(taskId);
        }),

    getMediaRefreshStats: adminTokenProcedure
        .input(adminStatsRangeSchema)
        .handler(({ input }) => {
            return adminMonitoringReads.getMediaRefreshStats(input);
        }),

    getApiMonitoringStats: adminTokenProcedure
        .input(adminStatsRangeSchema)
        .handler(({ input }) => {
            return adminService.getApiMonitoringStats(input);
        }),

    getAllUpdatesHistory: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return updateHistoryReads.getUserUpdatesPaginated(input);
        }),

    getMissingCovers: adminTokenProcedure
        .input(simpleSearchSchema)
        .handler(({ input }) => {
            return adminCoversReads.getMissingCovers(input);
        }),

    updateMediaCover: adminTokenProcedure
        .input(mediaCoverUpdateSchema)
        .handler(async ({ input, errors }) => {
            if (input.remove) throw errors.BAD_REQUEST({ message: "Provide an image link or upload a file." });
            await adminService.updateMissingCover(input);
        }),

    getBookCurationInbox: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return adminBookCurationReads.getBookCurationInbox(input);
        }),

    getBookMergePreview: adminTokenProcedure
        .input(adminMergeBooksSchema)
        .handler(({ input: { targetBookId, sourceBookIds } }) => {
            return adminBookCurationReads.getBookMergePreview(targetBookId, sourceBookIds);
        }),

    mergeBooks: adminTokenProcedure
        .input(adminMergeBooksSchema)
        .handler(({ input }) => {
            return adminBookCurationMutations.mergeBooksAndRecomputeStats(input);
        }),

    mergeAuthors: adminTokenProcedure
        .input(adminMergeAuthorsSchema)
        .handler(({ input }) => {
            return adminBookCurationMutations.mergeAuthorsChecked(input);
        }),

    dismissBookCurationSuggestion: adminTokenProcedure
        .input(strictIdSchema)
        .handler(({ input: { id } }) => {
            adminBookCurationMutations.dismissPendingSuggestion(id);
        }),

    getImports: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return importReads.getJobsForAdmin(input);
        }),

    getImportIssues: adminTokenProcedure
        .input(importJobItemsSchema)
        .handler(({ input: { jobId, page, perPage } }) => {
            return importReads.getIssuesForAdmin(jobId, page, perPage);
        }),

    listLogFiles: adminTokenProcedure.handler(() => listAdminLogFiles()),

    readLogFile: adminTokenProcedure
        .input(z.object({ fileName: z.string() }))
        .handler(({ input: { fileName } }) => readAdminLogFile(fileName)),
};
