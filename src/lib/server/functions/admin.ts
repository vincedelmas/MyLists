import {z} from "zod";
import {auth} from "@/lib/server/core/auth";
import {createServerFn} from "@tanstack/react-start";
import {RateLimiterRes} from "rate-limiter-flexible";
import {runTask} from "@/lib/server/tasks/task-runner";
import {getContainer} from "@/lib/server/core/container";
import {FormattedError} from "@/lib/utils/error-classes";
import {deleteCookie} from "@tanstack/react-start/server";
import {setSignedCookie} from "@/lib/server/core/signed-cookies";
import {createRateLimiter} from "@/lib/server/core/rate-limiter";
import {getAllTasksMetadata, getTask} from "@/lib/server/tasks/registry";
import {TaskHistoryRepository} from "@/lib/server/tasks/task-history.repository";
import {listAdminLogFiles, readAdminLogFile} from "@/lib/server/core/admin-logs-reader";
import {adminImportsSchema, importJobItemsSchema, searchTypeSchema} from "@/lib/schemas";
import {clearAdminCookie, isAdminAuthenticated, setAdminCookie, verifyAdminPassword} from "@/lib/server/core/admin-auth";
import {requiredAuthAndAdminRoleMiddleware, requiredAuthAndAdminTokenMiddleware} from "@/lib/server/middlewares/authentication";
import {
    adminApiMonitoringSchema,
    adminBookCurationSearchSchema,
    adminBookCurationSuggestionIdSchema,
    adminDeleteArchivedTaskSchema,
    adminListsSearchSchema,
    adminMergeAuthorsSchema,
    adminMergeBooksSchema,
    adminMissingCoversSchema,
    adminPostUpdateUserSchema,
    adminRefreshSchema,
    adminTriggerTaskSchema,
    adminUpdateMediaCoverSchema,
    adminUpdateYearRecapReleaseSchema,
} from "@/lib/schemas/admin.schema";


let adminAuthRateLimiter: ReturnType<typeof createRateLimiter> | undefined;

export const getAdminMissingCovers = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminMissingCoversSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getMissingCovers(data);
    });

export const postAdminUpdateMediaCover = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator((data) => adminUpdateMediaCoverSchema.parse(data instanceof FormData ? Object.fromEntries(data.entries()) : data))
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        await services.admin.updateMissingCover(data);
    });


export const getAdminBookCurationInbox = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminBookCurationSearchSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getBookCurationInbox(data);
    });


export const getAdminBookMergePreview = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminMergeBooksSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getBookMergePreview(data);
    });


export const postAdminMergeBooks = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminMergeBooksSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.mergeBooks(data);
    });


export const postAdminMergeAuthors = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminMergeAuthorsSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.mergeAuthors(data);
    });


export const postAdminApproveBookCoverSuggestion = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminBookCurationSuggestionIdSchema)
    .handler(async ({ data: { suggestionId } }) => {
        const { services } = await getContainer();
        await services.admin.approveBookCoverSuggestion(suggestionId);
    });


export const postAdminDismissBookCurationSuggestion = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminBookCurationSuggestionIdSchema)
    .handler(async ({ data: { suggestionId } }) => {
        const { services } = await getContainer();
        services.admin.dismissBookCurationSuggestion(suggestionId);
    });


export const getAdminImports = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminImportsSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.imports.getJobsForAdmin(data);
    });


export const getAdminImportIssues = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(importJobItemsSchema)
    .handler(async ({ data: { jobId, page, perPage } }) => {
        const { services } = await getContainer();
        return services.imports.getIssuesForAdmin(jobId, page, perPage);
    });


export const checkAdminAuth = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminRoleMiddleware])
    .handler(async ({ context: { currentUser } }) => {
        return isAdminAuthenticated(currentUser.id);
    });


export const adminAuth = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminRoleMiddleware])
    .validator(z.object({ password: z.string() }))
    .handler(async ({ data: { password }, context: { currentUser } }) => {
        const limiter = await (adminAuthRateLimiter ??= createRateLimiter({ points: 5, duration: 15 * 60, keyPrefix: "admin-auth" }));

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

        const isValidPassword = await verifyAdminPassword(password);
        if (!isValidPassword) {
            return {
                success: false,
                message: "Invalid Password",
            };
        }

        await limiter.delete(String(currentUser.id));
        await setAdminCookie(currentUser.id);

        return { success: true };
    });


export const getAdminOverview = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        const { services } = await getContainer();
        return services.admin.getUserOverview();
    });


export const postAdminUpdateYearRecapRelease = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminUpdateYearRecapReleaseSchema)
    .handler(async ({ data: { year, mode } }) => {
        const { services } = await getContainer();
        return services.yearRecap.updateReleaseMode(year, mode);
    });


export const getAdminYearRecapReleases = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        const { services } = await getContainer();
        return services.yearRecap.getReleases();
    });


export const getAdminMediaOverview = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        const { services } = await getContainer();
        return services.admin.getMediaOverview();
    });


export const getAdminListsOverview = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        const { services } = await getContainer();
        return services.admin.getListsOverview();
    });


export const getAdminLists = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminListsSearchSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getPaginatedLists(data);
    });


export const getAdminAllUsers = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(searchTypeSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getPaginatedUsers(data);
    });


export const getAdminInactiveAccountDeletions = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(searchTypeSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.inactiveAccount.getAdminOverview(data);
    });


export const postAdminUpdateUser = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminPostUpdateUserSchema)
    .handler(async ({ data: { userId, payload } }) => {
        const { services } = await getContainer();
        return services.admin.updateUser(userId, payload);
    });


export const getAdminTasks = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => getAllTasksMetadata());


export const postAdminTriggerTask = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminTriggerTaskSchema)
    .handler(async ({ data: { taskName, input } }) => {
        const task = getTask(taskName);
        if (!task) throw new FormattedError(`Task ${taskName} not found.`);

        const result = task.inputSchema.parse(input);

        await runTask({
            taskName: task.name,
            input: result as any,
            triggeredBy: "dashboard",
        });
    });


export const getAdminArchivedTasks = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        return TaskHistoryRepository.getArchivedTasks();
    });


export const postAdminDeleteArchivedTask = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminDeleteArchivedTaskSchema)
    .handler(async ({ data: { taskId } }) => {
        return TaskHistoryRepository.deleteArchivedTask(taskId);
    });


export const getAdminMediaRefreshStats = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminRefreshSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getMediaRefreshStats(data);
    });


export const getAdminApiMonitoringStats = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(adminApiMonitoringSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.admin.getApiMonitoringStats(data);
    });


export const getAdminAllUpdatesHistory = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(searchTypeSchema)
    .handler(async ({ data }) => {
        const { services } = await getContainer();
        return services.updateHistory.getUserUpdatesPaginated(data);
    });


export const postImpersonateUser = createServerFn({ method: "POST" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(z.object({ userId: z.coerce.number().int().positive() }))
    .handler(async ({ data: { userId } }) => {
        const ctx = await auth.$context;
        const { sessionData, sessionToken } = ctx.authCookies;

        const targetUser = await ctx.internalAdapter.findUserById(String(userId));
        if (!targetUser) throw new FormattedError("User not found");

        // 10 min session
        const newSession = await ctx.internalAdapter.createSession(
            targetUser.id,
            true,
            { expiresAt: new Date(Date.now() + (10 * 60 * 1000)) },
            true,
        );
        if (!newSession) throw new FormattedError("Failed to create session");

        // Delete current user and admin cookie
        clearAdminCookie();

        deleteCookie(sessionData.name, {
            path: sessionData.attributes.path,
            secure: sessionData.attributes.secure,
            domain: sessionData.attributes.domain,
        });

        // 10 min cookie
        await setSignedCookie(sessionToken.name, newSession.token, ctx.secret, 10 * 60);
    });


export const getAdminListLogFiles = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .handler(async () => {
        return listAdminLogFiles();
    });


export const getAdminReadLogFile = createServerFn({ method: "GET" })
    .middleware([requiredAuthAndAdminTokenMiddleware])
    .validator(z.object({ fileName: z.string() }))
    .handler(async ({ data: { fileName } }) => {
        return readAdminLogFile(fileName);
    });
