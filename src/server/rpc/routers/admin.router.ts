import * as z from "zod";
import {auth} from "@/server/core/auth/auth";
import {makeSignature} from "better-auth/crypto";
import {runTask} from "@/server/tasks/task-runner";
import {RateLimiterRes} from "rate-limiter-flexible";
import {deleteCookie, setCookie} from "@orpc/server/helpers";
import {createRateLimiter} from "@/server/core/cache/rate-limiter";
import {importJobItemsSchema} from "@/shared/schemas/imports.schema";
import {getAllTasksMetadata, getTask} from "@/server/tasks/registry";
import {adminProcedure, adminTokenProcedure} from "@/server/rpc/procedures";
import {TaskHistoryRepository} from "@/server/tasks/task-history.repository";
import * as yearRecapReads from "@/server/domain/year-recap/year-recap.reads";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";
import * as yearRecapMutations from "@/server/domain/year-recap/year-recap.mutations";
import * as inactiveAccountReads from "@/server/domain/account/inactive-account.reads";
import {listAdminLogFiles, readAdminLogFile} from "@/server/domain/admin/admin-logs-reader";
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
        return isAdminAuthenticated(reqHeaders, currentUser.id);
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
            await setAdminCookie(resHeaders, currentUser.id);

            return { success: true };
        }),

    getOverview: adminTokenProcedure.handler(({ context: { container } }) => {
        return container.services.admin.getUserOverview();
    }),

    getMediaOverview: adminTokenProcedure.handler(({ context: { container } }) => {
        return container.services.admin.getMediaOverview();
    }),

    getListsOverview: adminTokenProcedure.handler(({ context: { container } }) => {
        return container.services.admin.getListsOverview();
    }),

    getLists: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getPaginatedLists(input);
        }),

    getUsers: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getPaginatedUsers(input);
        }),

    updateUser: adminTokenProcedure
        .input(adminPostUpdateUserSchema)
        .handler(({ input: { userId, payload }, context: { container } }) => {
            return container.services.admin.updateUser(userId, payload);
        }),

    impersonateUser: adminTokenProcedure
        .input(strictIdSchema)
        .handler(async ({ input: { id: userId }, context: { resHeaders }, errors }) => {
            const ctx = await auth.$context;
            const { sessionData, sessionToken } = ctx.authCookies;

            const targetUser = await ctx.internalAdapter.findUserById(String(userId));
            if (!targetUser) throw errors.BAD_REQUEST({ message: "User not found" });

            const newSession = await ctx.internalAdapter.createSession(
                targetUser.id,
                true,
                { expiresAt: new Date(Date.now() + (10 * 60 * 1000)) },
                true,
            );
            if (!newSession) throw errors.BAD_REQUEST({ message: "Failed to create session" });

            clearAdminCookie(resHeaders);

            deleteCookie(resHeaders, sessionData.name, {
                path: sessionData.attributes.path,
                secure: sessionData.attributes.secure,
                domain: sessionData.attributes.domain,
            });

            const signature = await makeSignature(newSession.token, ctx.secret);
            const sameSite = typeof sessionToken.attributes.sameSite === "string"
                ? sessionToken.attributes.sameSite.toLowerCase() as "lax" | "strict" | "none"
                : sessionToken.attributes.sameSite;

            setCookie(resHeaders, sessionToken.name, `${newSession.token}.${signature}`, {
                path: sessionToken.attributes.path ?? "/",
                domain: sessionToken.attributes.domain,
                secure: sessionToken.attributes.secure,
                httpOnly: sessionToken.attributes.httpOnly ?? true,
                sameSite: sameSite ?? "lax",
                maxAge: 10 * 60,
                encode: encodeURIComponent,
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
        return TaskHistoryRepository.getArchivedTasks();
    }),

    deleteArchivedTask: adminTokenProcedure
        .input(adminDeleteArchivedTaskSchema)
        .handler(({ input: { taskId } }) => {
            return TaskHistoryRepository.deleteArchivedTask(taskId);
        }),

    getMediaRefreshStats: adminTokenProcedure
        .input(adminStatsRangeSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getMediaRefreshStats(input);
        }),

    getApiMonitoringStats: adminTokenProcedure
        .input(adminStatsRangeSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getApiMonitoringStats(input);
        }),

    getAllUpdatesHistory: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input }) => {
            return updateHistoryReads.getUserUpdatesPaginated(input);
        }),

    getMissingCovers: adminTokenProcedure
        .input(simpleSearchSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getMissingCovers(input);
        }),

    updateMediaCover: adminTokenProcedure
        .input(mediaCoverUpdateSchema)
        .handler(async ({ input, context: { container }, errors }) => {
            if (input.remove) throw errors.BAD_REQUEST({ message: "Provide an image link or upload a file." });
            await container.services.admin.updateMissingCover(input);
        }),

    getBookCurationInbox: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getBookCurationInbox(input);
        }),

    getBookMergePreview: adminTokenProcedure
        .input(adminMergeBooksSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.getBookMergePreview(input);
        }),

    mergeBooks: adminTokenProcedure
        .input(adminMergeBooksSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.mergeBooks(input);
        }),

    mergeAuthors: adminTokenProcedure
        .input(adminMergeAuthorsSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.admin.mergeAuthors(input);
        }),

    dismissBookCurationSuggestion: adminTokenProcedure
        .input(strictIdSchema)
        .handler(({ input: { id }, context: { container } }) => {
            container.services.admin.dismissBookCurationSuggestion(id);
        }),

    getImports: adminTokenProcedure
        .input(adminSearchSchema)
        .handler(({ input, context: { container } }) => {
            return container.services.imports.getJobsForAdmin(input);
        }),

    getImportIssues: adminTokenProcedure
        .input(importJobItemsSchema)
        .handler(({ input: { jobId, page, perPage }, context: { container } }) => {
            return container.services.imports.getIssuesForAdmin(jobId, page, perPage);
        }),

    listLogFiles: adminTokenProcedure.handler(() => listAdminLogFiles()),

    readLogFile: adminTokenProcedure
        .input(z.object({ fileName: z.string() }))
        .handler(({ input: { fileName } }) => readAdminLogFile(fileName)),
};
