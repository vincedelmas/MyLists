import {paginate} from "@/server/database/pagination";
import {IMPORT_RETENTION_DAYS} from "@/shared/utils/constants";
import {getDbClient} from "@/server/database/async-storage";
import {importItems, importJobs, user} from "@/server/database/schema";
import {ImportItemStatus, ImportJobStatus, type MediaType} from "@/shared/utils/enums";
import type {AdminImportsSearch} from "@/shared/schemas/admin.schema";
import type {ImportItemsFilter} from "@/shared/schemas/imports.schema";
import {ACTIVE_IMPORT_JOB_STATUSES, TERMINAL_IMPORT_JOB_STATUSES} from "@/shared/utils/imports";
import {ImportItemOutcome, ImportJobCounterDelta, ParsedImportItem} from "@/shared/types/imports.types";
import {and, asc, count, desc, eq, exists, getTableColumns, inArray, isNull, like, lt, lte, notExists, or, sql} from "drizzle-orm";


const INSERT_BATCH_SIZE = 300;


export class ImportRepository {
    static getJobsForAdmin({ page, perPage, search, status }: AdminImportsSearch) {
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
                    .get()!.count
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
                    .limit(limit).offset(offset)
                    .all();
            },
        });
    }

    static requeueInterruptedJobs() {
        const db = getDbClient();

        const interruptedJobs = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(eq(importJobs.status, ImportJobStatus.PROCESSING)).all();

        if (interruptedJobs.length === 0) return [];

        const interruptedJobIds = interruptedJobs.map(job => job.id);

        db.update(importItems)
            .set({
                updatedAt: sql`datetime('now')`,
                status: ImportItemStatus.QUEUED,
            })
            .where(and(
                inArray(importItems.jobId, interruptedJobIds),
                eq(importItems.status, ImportItemStatus.PROCESSING),
            )).run();

        return db
            .update(importJobs)
            .set({
                error: null,
                startedAt: null,
                status: ImportJobStatus.QUEUED,
                updatedAt: sql`datetime('now')`,
            })
            .where(and(
                inArray(importJobs.id, interruptedJobIds),
                eq(importJobs.status, ImportJobStatus.PROCESSING),
            ))
            .returning()
            .all();
    }

    static pauseProcessingJob(jobId: number, error: string, retryAt: number) {
        const db = getDbClient();
        const activeJob = db.select({ id: importJobs.id }).from(importJobs)
            .where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PROCESSING)));

        db.update(importItems)
            .set({ status: ImportItemStatus.QUEUED, updatedAt: sql`datetime('now')` })
            .where(and(exists(activeJob), eq(importItems.jobId, jobId), eq(importItems.status, ImportItemStatus.PROCESSING)))
            .run();

        return db.update(importJobs).set({
            status: ImportJobStatus.QUEUED,
            error: error.slice(0, 2_000),
            nextAttemptAt: new Date(Math.ceil(retryAt / 1000) * 1000).toISOString().slice(0, 19).replace("T", " "),
            updatedAt: sql`datetime('now')`,
        }).where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PROCESSING)))
            .returning().get() ?? null;
    }

    static markProcessingJobFailed(jobId: number, error: string) {
        const db = getDbClient();

        const activeJob = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(and(
                eq(importJobs.id, jobId),
                eq(importJobs.status, ImportJobStatus.PROCESSING),
            ));

        const unfinishedItems = db.update(importItems)
            .set({
                status: ImportItemStatus.FAILED,
                updatedAt: sql`datetime('now')`,
                statusReason: error.slice(0, 500),
            })
            .where(and(
                exists(activeJob),
                eq(importItems.jobId, jobId),
                inArray(importItems.status, [ImportItemStatus.QUEUED, ImportItemStatus.PROCESSING]),
            ))
            .returning({ id: importItems.id })
            .all();

        const [job] = db
            .update(importJobs)
            .set({
                status: ImportJobStatus.FAILED,
                updatedAt: sql`datetime('now')`,
                finishedAt: sql`datetime('now')`,
                error: error.slice(0, 2_000),
                failedCount: sql`${importJobs.failedCount} + ${unfinishedItems.length}`,
                processedCount: sql`${importJobs.processedCount} + ${unfinishedItems.length}`,
            })
            .where(and(
                eq(importJobs.id, jobId),
                eq(importJobs.status, ImportJobStatus.PROCESSING),
            ))
            .returning()
            .all();

        return job ?? null;
    }

    static finalizeProcessingJob(jobId: number) {
        const db = getDbClient();

        const unfinishedItems = db
            .select({ id: importItems.id })
            .from(importItems)
            .where(and(
                eq(importItems.jobId, jobId),
                inArray(importItems.status, [ImportItemStatus.QUEUED, ImportItemStatus.PROCESSING]),
            ));

        const [job] = db
            .update(importJobs)
            .set({
                updatedAt: sql`datetime('now')`,
                finishedAt: sql`datetime('now')`,
                status: sql`
                    CASE
                        WHEN ${importJobs.failedCount} > 0 OR ${importJobs.skippedCount} > 0
                        THEN ${ImportJobStatus.COMPLETED_WITH_ERRORS}
                        ELSE ${ImportJobStatus.COMPLETED}
                    END
                `,
            })
            .where(and(
                eq(importJobs.id, jobId),
                eq(importJobs.status, ImportJobStatus.PROCESSING),
                eq(importJobs.processedCount, importJobs.totalCount),
                notExists(unfinishedItems),
                sql`
                    ${importJobs.processedCount} =
                    ${importJobs.completedCount} + ${importJobs.existingCount} + ${importJobs.failedCount} + ${importJobs.skippedCount}
                `,
            ))
            .returning()
            .all();

        return job ?? null;
    }

    static markItemsProcessing(jobId: number, itemIds: number[]) {
        if (itemIds.length === 0) return [];

        const db = getDbClient();

        const activeJob = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PROCESSING)));

        return db
            .update(importItems)
            .set({
                updatedAt: sql`datetime('now')`,
                status: ImportItemStatus.PROCESSING,
            }).where(and(
                exists(activeJob),
                eq(importItems.jobId, jobId),
                inArray(importItems.id, itemIds),
                eq(importItems.status, ImportItemStatus.QUEUED),
            )).returning({ id: importItems.id })
            .all();
    }

    static settleProcessingItems(jobId: number, outcomes: ImportItemOutcome[]) {
        if (outcomes.length === 0) return [];

        const values = sql.join(outcomes.map(outcome => sql`(
            ${outcome.itemId},
            ${outcome.status},
            ${outcome.matchedMediaId ?? null},
            ${outcome.statusReason?.slice(0, 500) ?? null},
            ${"mediaType" in outcome ? outcome.mediaType ?? null : null}
        )`), sql.raw(", "));

        return getDbClient().all<{ id: number; status: ImportItemStatus }>(sql`
            WITH outcome_values(item_id, next_status, matched_media_id, status_reason, resolved_media_type) AS (
                VALUES ${values}
            )
            UPDATE ${importItems}
            SET
                status = (SELECT next_status FROM outcome_values WHERE item_id = id),
                matched_media_id = (SELECT matched_media_id FROM outcome_values WHERE item_id = id),
                status_reason = (SELECT status_reason FROM outcome_values WHERE item_id = id),
                media_type = COALESCE((SELECT resolved_media_type FROM outcome_values WHERE item_id = id), media_type),
                updated_at = datetime('now')
            WHERE job_id = ${jobId}
              AND status = ${ImportItemStatus.PROCESSING}
              AND id IN (SELECT item_id FROM outcome_values)
              AND EXISTS (
                  SELECT 1
                  FROM ${importJobs}
                  WHERE ${importJobs.id} = ${jobId}
                    AND ${importJobs.status} = ${ImportJobStatus.PROCESSING}
              )
            RETURNING id, status
        `);
    }

    static incrementJobCounters(jobId: number, delta: ImportJobCounterDelta) {
        const [job] = getDbClient()
            .update(importJobs)
            .set({
                updatedAt: sql`datetime('now')`,
                failedCount: sql`${importJobs.failedCount} + ${delta.failedCount}`,
                skippedCount: sql`${importJobs.skippedCount} + ${delta.skippedCount}`,
                existingCount: sql`${importJobs.existingCount} + ${delta.existingCount}`,
                completedCount: sql`${importJobs.completedCount} + ${delta.completedCount}`,
                processedCount: sql`${importJobs.processedCount} + ${delta.processedCount}`,
            })
            .where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PROCESSING)))
            .returning()
            .all();

        return job ?? null;
    }

    static claimNextQueuedJob() {
        const db = getDbClient();

        const nextQueuedJob = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(and(
                eq(importJobs.status, ImportJobStatus.QUEUED),
                or(isNull(importJobs.nextAttemptAt), lte(importJobs.nextAttemptAt, sql`datetime('now')`)),
            ))
            .orderBy(asc(importJobs.createdAt), asc(importJobs.id))
            .limit(1);

        const processingJob = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(eq(importJobs.status, ImportJobStatus.PROCESSING));

        const [claimedJob] = db
            .update(importJobs)
            .set({
                startedAt: sql`datetime('now')`,
                updatedAt: sql`datetime('now')`,
                status: ImportJobStatus.PROCESSING,
                nextAttemptAt: null,
                error: null,
            })
            .where(and(
                notExists(processingJob),
                eq(importJobs.id, nextQueuedJob),
                eq(importJobs.status, ImportJobStatus.QUEUED),
            ))
            .returning()
            .all();

        return claimedJob ?? null;
    }

    static createJob(userId: number, source: string) {
        const [job] = getDbClient()
            .insert(importJobs)
            .values({
                userId,
                source,
                status: ImportJobStatus.PARSING,
            }).returning()
            .all();

        return job;
    }

    static findActiveJobForUser(userId: number) {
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
    }

    static deleteQueuedOrTerminalJob(jobId: number, userId: number) {
        // Check status in the DELETE itself so a processor claiming the job wins safely.
        const [deletedJob] = getDbClient()
            .delete(importJobs)
            .where(and(
                eq(importJobs.id, jobId),
                eq(importJobs.userId, userId),
                inArray(importJobs.status, [ImportJobStatus.QUEUED, ...TERMINAL_IMPORT_JOB_STATUSES]),
            ))
            .returning({ id: importJobs.id })
            .all();

        return deletedJob ?? null;
    }

    static deleteExpiredFinishedJobs(retentionDays = IMPORT_RETENTION_DAYS) {
        const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
        const deletedJobs = getDbClient()
            .delete(importJobs)
            .where(and(
                inArray(importJobs.status, TERMINAL_IMPORT_JOB_STATUSES),
                sql`coalesce(${importJobs.finishedAt}, ${importJobs.updatedAt}) < datetime(${cutoff})`,
            ))
            .returning({ id: importJobs.id })
            .all();

        return deletedJobs.length;
    }

    static getQueuedItemsForProcessingJob(jobId: number) {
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
    }

    static findJobForUser(jobId: number, userId: number) {
        return getDbClient()
            .select()
            .from(importJobs)
            .where(and(eq(importJobs.id, jobId), eq(importJobs.userId, userId)))
            .get();
    }

    static getAllUserJobs(userId: number) {
        return getDbClient()
            .select()
            .from(importJobs)
            .where(eq(importJobs.userId, userId))
            .orderBy(desc(importJobs.createdAt), desc(importJobs.id))
            .all();
    }

    static findItemForJob(jobId: number, itemId: number) {
        return getDbClient()
            .select()
            .from(importItems)
            .where(and(eq(importItems.jobId, jobId), eq(importItems.id, itemId)))
            .get();
    }

    static resolveUnresolvedItem(params: {
        jobId: number;
        itemId: number;
        statusReason: string;
        matchedMediaId: number;
        resolvedMediaType: MediaType;
        previousStatus: typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
        nextStatus: typeof ImportItemStatus.COMPLETED | typeof ImportItemStatus.EXISTING;
    }) {
        const db = getDbClient();
        const { jobId, itemId, previousStatus, nextStatus, matchedMediaId, resolvedMediaType, statusReason } = params;

        const updatedItem = db
            .update(importItems)
            .set({
                matchedMediaId,
                status: nextStatus,
                mediaType: resolvedMediaType,
                updatedAt: sql`datetime('now')`,
                statusReason: statusReason.slice(0, 500),
            })
            .where(and(
                eq(importItems.id, itemId),
                eq(importItems.jobId, jobId),
                eq(importItems.status, previousStatus),
            ))
            .returning({ id: importItems.id })
            .get();

        if (!updatedItem) return null;

        const existingDelta = nextStatus === ImportItemStatus.EXISTING ? 1 : 0;
        const failedDelta = previousStatus === ImportItemStatus.FAILED ? -1 : 0;
        const completedDelta = nextStatus === ImportItemStatus.COMPLETED ? 1 : 0;
        const skippedDelta = previousStatus === ImportItemStatus.SKIPPED ? -1 : 0;

        return db
            .update(importJobs)
            .set({
                updatedAt: sql`datetime('now')`,
                failedCount: sql`${importJobs.failedCount} + ${failedDelta}`,
                skippedCount: sql`${importJobs.skippedCount} + ${skippedDelta}`,
                existingCount: sql`${importJobs.existingCount} + ${existingDelta}`,
                completedCount: sql`${importJobs.completedCount} + ${completedDelta}`,
                status: sql`
                    CASE
                        WHEN ${importJobs.status} = ${ImportJobStatus.COMPLETED_WITH_ERRORS}
                            AND (${importJobs.failedCount} + ${failedDelta}) = 0
                            AND (${importJobs.skippedCount} + ${skippedDelta}) = 0
                        THEN ${ImportJobStatus.COMPLETED}
                        ELSE ${importJobs.status}
                    END
                `,
            })
            .where(and(eq(importJobs.id, jobId), inArray(importJobs.status, TERMINAL_IMPORT_JOB_STATUSES)))
            .returning()
            .get() ?? null;
    }

    static countJobsAhead(job: typeof importJobs.$inferSelect) {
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
            )).get();

        return result?.count ?? 0;
    }

    static getJobItems(
        jobId: number,
        options: { page?: number; perPage?: number; filter?: ImportItemsFilter; search?: string } = {},
    ) {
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
    }

    static insertParsedItems(jobId: number, items: ParsedImportItem[]) {
        for (let offset = 0; offset < items.length; offset += INSERT_BATCH_SIZE) {
            const batch = items.slice(offset, offset + INSERT_BATCH_SIZE);

            getDbClient()
                .insert(importItems)
                .values(batch.map((item) => ({
                    jobId,
                    name: item.name,
                    status: item.status,
                    payload: item.payload,
                    rowNumber: item.rowNumber,
                    mediaType: item.mediaType,
                    releaseDate: item.releaseDate,
                    statusReason: item.statusReason,
                    externalApiId: item.externalApiId,
                    externalApiSource: item.externalApiSource,
                }))).run();
        }
    }

    static markJobQueued(jobId: number, totalCount: number, failedCount: number, skippedCount = 0) {
        const [job] = getDbClient()
            .update(importJobs)
            .set({
                totalCount,
                failedCount,
                skippedCount,
                status: ImportJobStatus.QUEUED,
                updatedAt: sql`datetime('now')`,
                processedCount: failedCount + skippedCount,
            })
            .where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PARSING)))
            .returning()
            .all();

        return job ?? null;
    }

    static markJobFailed(jobId: number, error: string, failedRowCount = 0) {
        const [job] = getDbClient()
            .update(importJobs)
            .set({
                totalCount: failedRowCount,
                failedCount: failedRowCount,
                processedCount: failedRowCount,
                status: ImportJobStatus.FAILED,
                updatedAt: sql`datetime('now')`,
                finishedAt: sql`datetime('now')`,
                error: error.slice(0, 2_000),
            })
            .where(and(eq(importJobs.id, jobId), eq(importJobs.status, ImportJobStatus.PARSING)))
            .returning()
            .all();

        return job ?? null;
    }
}
