import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {ACTIVE_IMPORT_JOB_STATUSES} from "@/shared/utils/imports";
import type {AdminImportsSearch} from "@/shared/schemas/admin.schema";
import {importItems, importJobs, user} from "@/server/database/schema";
import type {ImportItemsFilter} from "@/shared/schemas/imports.schema";
import type {ImportItemsSelect} from "@/server/domain/imports/imports.types";
import {ImportItemStatus, ImportJobStatus, type ImportMediaType} from "@/shared/utils/enums";
import {and, asc, count, desc, eq, getTableColumns, inArray, isNull, like, lt, lte, or, sql} from "drizzle-orm";


export type ImportJobRow = typeof importJobs.$inferSelect;


export const getJobsForAdmin = ({ page, perPage, search, status }: AdminImportsSearch) => {
    const db = getDbClient();
    const condition = and(
        status ? eq(importJobs.status, status) : undefined,
        search ? or(like(user.name, `%${search}%`), eq(sql`cast(${importJobs.id} as text)`, search)) : undefined,
    );

    return paginate({
        page,
        perPage,
        maxPerPage: 50,
        getTotal: () => {
            return db
                .select({ count: count() })
                .from(importJobs)
                .innerJoin(user, eq(user.id, importJobs.userId))
                .where(condition)
                .get()!.count;
        },
        getItems: ({ limit, offset }) => {
            return db
                .select({
                    ...getTableColumns(importJobs),
                    username: user.name,
                    processingDurationMs: sql<number | null>`(unixepoch(coalesce(${importJobs.finishedAt}, CASE WHEN ${importJobs.nextAttemptAt} IS NOT NULL THEN ${importJobs.updatedAt} END, CURRENT_TIMESTAMP)) - unixepoch(${importJobs.startedAt})) * 1000`,
                })
                .from(importJobs)
                .innerJoin(user, eq(user.id, importJobs.userId))
                .where(condition)
                .orderBy(desc(importJobs.createdAt), desc(importJobs.id))
                .limit(limit)
                .offset(offset)
                .all();
        },
    });
};


export const findActiveJobForUser = (userId: number) => {
    return getDbClient()
        .select({
            id: importJobs.id,
            source: importJobs.source,
            status: importJobs.status,
            createdAt: importJobs.createdAt,
            updatedAt: importJobs.updatedAt,
            startedAt: importJobs.startedAt,
        })
        .from(importJobs)
        .where(and(
            eq(importJobs.userId, userId),
            inArray(importJobs.status, ACTIVE_IMPORT_JOB_STATUSES),
        ))
        .orderBy(desc(importJobs.createdAt), desc(importJobs.id))
        .get();
};


export const getQueuedItemsForProcessingJob = (jobId: number) => {
    return getDbClient()
        .select({ ...getTableColumns(importItems) })
        .from(importItems)
        .innerJoin(importJobs, eq(importJobs.id, importItems.jobId))
        .where(and(
            eq(importItems.jobId, jobId),
            eq(importItems.status, ImportItemStatus.QUEUED),
            eq(importJobs.status, ImportJobStatus.PROCESSING),
        ))
        .orderBy(asc(importItems.mediaType), asc(importItems.rowNumber))
        .all();
};


export const getQueuedItemsByMediaType = (jobId: number) => {
    const items = getQueuedItemsForProcessingJob(jobId);
    const groups = new Map<ImportMediaType, ImportItemsSelect[]>();

    for (const item of items) {
        if (!item.mediaType) {
            throw new Error(`Queued import item ${item.id} has no media type`);
        }

        const group = groups.get(item.mediaType) ?? [];
        group.push(item as ImportItemsSelect);
        groups.set(item.mediaType, group);
    }

    return groups;
};


export const findJobForUser = (jobId: number, userId: number) => {
    return getDbClient()
        .select()
        .from(importJobs)
        .where(and(eq(importJobs.id, jobId), eq(importJobs.userId, userId)))
        .get();
};


const findItemForJob = (jobId: number, itemId: number) => {
    return getDbClient()
        .select()
        .from(importItems)
        .where(and(eq(importItems.jobId, jobId), eq(importItems.id, itemId)))
        .get();
};


export const countJobsAhead = (job: ImportJobRow) => {
    const result = getDbClient()
        .select({ count: count() })
        .from(importJobs)
        .where(or(
            eq(importJobs.status, ImportJobStatus.PROCESSING),
            and(
                eq(importJobs.status, ImportJobStatus.QUEUED),
                or(isNull(importJobs.nextAttemptAt), lte(importJobs.nextAttemptAt, sql`datetime('now')`)),
                or(
                    lt(importJobs.createdAt, job.createdAt),
                    and(eq(importJobs.createdAt, job.createdAt), lt(importJobs.id, job.id)),
                ),
            ),
        ))
        .get();

    return result?.count ?? 0;
};


const withQueuePosition = (job: ImportJobRow) => {
    let jobsAhead: number | null = null;
    if (job.status === ImportJobStatus.PROCESSING) {
        jobsAhead = 0;
    }
    else if (job.status === ImportJobStatus.QUEUED && !job.nextAttemptAt) {
        jobsAhead = countJobsAhead(job);
    }

    return { job, jobsAhead };
};


export const getImportJob = (userId: number, jobId: number) => {
    const job = findJobForUser(jobId, userId);
    if (!job) throw rpcErrors.NOT_FOUND();

    return withQueuePosition(job);
};


export const getAllUserJobs = (userId: number) => {
    const jobs = getDbClient()
        .select()
        .from(importJobs)
        .where(eq(importJobs.userId, userId))
        .orderBy(desc(importJobs.createdAt), desc(importJobs.id))
        .all();

    return jobs.map((job) => withQueuePosition(job));
};


const getJobItems = (
    jobId: number,
    options: { page?: number; perPage?: number; filter?: ImportItemsFilter; search?: string } = {},
) => {
    const { page, perPage, filter = "issues", search } = options;

    const statusCondition = filter === "all"
        ? undefined
        : filter === "issues"
            ? inArray(importItems.status, [ImportItemStatus.FAILED, ImportItemStatus.SKIPPED])
            : eq(importItems.status, filter as ImportItemStatus);

    const searchCondition = search ? like(importItems.name, `%${search}%`) : undefined;
    const condition = and(eq(importItems.jobId, jobId), statusCondition, searchCondition);

    return paginate({
        page,
        perPage,
        maxPerPage: 25,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(importItems)
                .where(condition)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getDbClient()
                .select({
                    id: importItems.id,
                    name: importItems.name,
                    status: importItems.status,
                    payload: importItems.payload,
                    rowNumber: importItems.rowNumber,
                    mediaType: importItems.mediaType,
                    releaseDate: importItems.releaseDate,
                    statusReason: importItems.statusReason,
                    externalApiId: importItems.externalApiId,
                    matchedMediaId: importItems.matchedMediaId,
                    externalApiSource: importItems.externalApiSource,
                })
                .from(importItems)
                .where(condition)
                .orderBy(asc(importItems.rowNumber))
                .limit(limit)
                .offset(offset)
                .all();
        },
    });
};


export const getUserJobItems = (
    userId: number,
    jobId: number,
    options: { page?: number; perPage?: number; filter?: ImportItemsFilter; search?: string } = {},
) => {
    const job = findJobForUser(jobId, userId);
    if (!job) throw rpcErrors.NOT_FOUND();

    return getJobItems(job.id, options);
};


export const getUnresolvedItem = (userId: number, jobId: number, itemId: number) => {
    const job = findJobForUser(jobId, userId);
    if (!job) throw rpcErrors.NOT_FOUND();

    const item = findItemForJob(job.id, itemId);
    if (!item) throw rpcErrors.NOT_FOUND();

    if (item.status !== ImportItemStatus.SKIPPED && item.status !== ImportItemStatus.FAILED) {
        throw rpcErrors.BAD_REQUEST({ message: "This item has already been resolved." });
    }

    return { job, item };
};


export const getIssuesForAdmin = (jobId: number, page?: number, perPage?: number) => {
    return getJobItems(jobId, { page, perPage, filter: "issues" });
};
