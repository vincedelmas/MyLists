import {logger} from "@/server/core/logger";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {IMPORT_RETENTION_DAYS} from "@/shared/utils/constants";
import {importItems, importJobs} from "@/server/database/schema";
import * as importReads from "@/server/domain/imports/import.reads";
import {TERMINAL_IMPORT_JOB_STATUSES} from "@/shared/utils/imports";
import {parseMyListsJson} from "@/server/domain/imports/mylists.parser";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {ImportItemStatus, ImportJobStatus, type MediaType} from "@/shared/utils/enums";
import {and, asc, eq, exists, inArray, isNull, lte, notExists, or, sql} from "drizzle-orm";
import type {ImportItemOutcome, ImportJobCounterDelta, ImportParser, ParsedImport, ParsedImportItem} from "@/server/domain/imports/imports.types";


const INSERT_BATCH_SIZE = 300;
const OUTCOME_BATCH_SIZE = 200;
const ACTIVE_IMPORT_ERROR = "You already have an import in progress. Wait for it to finish before starting another.";


export const requeueInterruptedJobs = () => {
    return withTransaction(() => {
        const db = getDbClient();

        const interruptedJobs = db
            .select({ id: importJobs.id })
            .from(importJobs)
            .where(eq(importJobs.status, ImportJobStatus.PROCESSING))
            .all();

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
            ))
            .run();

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
    });
};


export const pauseProcessingJob = (jobId: number, error: string, retryAt: number) => {
    return withTransaction(() => {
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
    });
};


export const markProcessingJobFailed = (jobId: number, error: string) => {
    return withTransaction(() => {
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
    });
};


export const finalizeProcessingJob = (jobId: number) => {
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
};


export const markItemsProcessing = (jobId: number, itemIds: number[]) => {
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
        })
        .where(and(
            exists(activeJob),
            eq(importItems.jobId, jobId),
            inArray(importItems.id, itemIds),
            eq(importItems.status, ImportItemStatus.QUEUED),
        ))
        .returning({ id: importItems.id })
        .all();
};


export const settleProcessingItems = (jobId: number, outcomes: ImportItemOutcome[]) => {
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
};


export const incrementJobCounters = (jobId: number, delta: ImportJobCounterDelta) => {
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
};


export const applyItemOutcomes = (jobId: number, outcomes: ImportItemOutcome[]) => {
    const appliedItems: { id: number; status: ImportItemStatus }[] = [];

    for (let offset = 0; offset < outcomes.length; offset += OUTCOME_BATCH_SIZE) {
        const batch = outcomes.slice(offset, offset + OUTCOME_BATCH_SIZE);
        const uniqueBatch = [...new Map(batch.map(outcome => [outcome.itemId, outcome])).values()];

        const committedItems = withTransaction(() => {
            const items = settleProcessingItems(jobId, uniqueBatch);
            if (items.length === 0) return [];

            const delta = {
                failedCount: 0,
                skippedCount: 0,
                existingCount: 0,
                completedCount: 0,
                processedCount: items.length,
            };

            for (const item of items) {
                if (item.status === ImportItemStatus.FAILED) delta.failedCount++;
                else if (item.status === ImportItemStatus.SKIPPED) delta.skippedCount++;
                else if (item.status === ImportItemStatus.EXISTING) delta.existingCount++;
                else if (item.status === ImportItemStatus.COMPLETED) delta.completedCount++;
            }

            const updatedJob = incrementJobCounters(jobId, delta);
            if (!updatedJob) {
                throw new Error(`Import job ${jobId} is no longer in processing state`);
            }

            return items;
        });

        appliedItems.push(...committedItems);
    }

    return appliedItems;
};


export const claimNextQueuedJob = () => {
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
};


export const createJob = (userId: number, source: string) => {
    const [job] = getDbClient()
        .insert(importJobs)
        .values({
            userId,
            source,
            status: ImportJobStatus.PARSING,
        })
        .returning()
        .all();

    return job;
};


export const insertParsedItems = (jobId: number, items: ParsedImportItem[]) => {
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
            })))
            .run();
    }
};


export const markJobQueued = (jobId: number, totalCount: number, failedCount: number, skippedCount = 0) => {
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
};


export const markJobFailed = (jobId: number, error: string, failedRowCount = 0) => {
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
};


export const deleteQueuedOrTerminalJob = (jobId: number, userId: number) => {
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
};


export const deleteImportJob = (userId: number, jobId: number) => {
    const deletedJob = deleteQueuedOrTerminalJob(jobId, userId);
    if (deletedJob) return deletedJob;

    const job = importReads.findJobForUser(jobId, userId);
    if (!job) throw rpcErrors.NOT_FOUND();

    if (job.status === ImportJobStatus.PROCESSING) {
        throw rpcErrors.BAD_REQUEST({ message: "This import has already started processing and cannot be deleted. Please wait for it to finish." });
    }

    throw rpcErrors.BAD_REQUEST({ message: "Only queued or finished import jobs can be deleted." });
};


export const deleteExpiredFinishedJobs = (retentionDays = IMPORT_RETENTION_DAYS) => {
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
};


export const resolveUnresolvedItem = (params: {
    jobId: number;
    itemId: number;
    statusReason: string;
    matchedMediaId: number;
    resolvedMediaType: MediaType;
    previousStatus: typeof ImportItemStatus.SKIPPED | typeof ImportItemStatus.FAILED;
    nextStatus: typeof ImportItemStatus.COMPLETED | typeof ImportItemStatus.EXISTING;
}) => {
    return withTransaction(() => {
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
    });
};


export const createImportJob = (userId: number, contents: string, parseImport: ImportParser = parseMyListsJson) => {
    const activeJob = importReads.findActiveJobForUser(userId);
    if (activeJob) throw rpcErrors.BAD_REQUEST({ message: ACTIVE_IMPORT_ERROR });

    let parsed: ParsedImport | string;
    try {
        parsed = parseImport(contents);
    }
    catch (error) {
        parsed = error instanceof Error
            ? error.message
            : "The import could not be parsed. Please re-export your list and try again.";
    }

    try {
        // Commit queued or failed job in one transaction.
        // A stopped web process must never leave user blocked by half-created job.
        return withTransaction(() => {
            const job = createJob(userId, typeof parsed === "string" ? "mylists" : parsed.source);
            if (typeof parsed === "string") {
                const failedJob = markJobFailed(job.id, parsed);
                if (!failedJob) throw new Error(`Import job ${job.id} could not be marked failed`);
                return failedJob;
            }

            insertParsedItems(job.id, parsed.items);
            if (parsed.failedCount === parsed.totalCount) {
                const failedJob = markJobFailed(
                    job.id,
                    "All items are invalid. Review the item errors below and upload a corrected file.",
                    parsed.totalCount,
                );
                if (!failedJob) throw new Error(`Import job ${job.id} could not be marked failed`);
                return failedJob;
            }

            const skippedCount = parsed.items.filter(item => item.status === ImportItemStatus.SKIPPED).length;
            const queuedJob = markJobQueued(job.id, parsed.totalCount, parsed.failedCount, skippedCount);
            if (!queuedJob) {
                throw new Error(`Import job ${job.id} is no longer in parsing state`);
            }

            return queuedJob;
        });
    }
    catch (error) {
        const message = String(error instanceof Error ? error.cause ?? error : error);
        if (message.includes("ux_import_jobs_user_active") || message.includes("import_jobs.user_id")) {
            throw rpcErrors.BAD_REQUEST({ message: ACTIVE_IMPORT_ERROR });
        }

        logger.error({ err: error, userId }, "Could not save import job");
        throw rpcErrors.BAD_REQUEST({ message: "The import could not be saved. Please try again." });
    }
};
