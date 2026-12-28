import {eq, sql} from "drizzle-orm";
import Database from "bun:sqlite";
import {importItems, importJobs, user} from "@/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {ParsedImportItem} from "@/server/domain/imports/imports.types";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {RpcNotFoundError} from "@/shared/schemas/rpc-errors.schema";
import {ImportItemStatus, ImportJobStatus, MediaType} from "@/shared/utils/enums";
import * as importReads from "@/server/domain/imports/import.reads";
import * as importMutations from "@/server/domain/imports/import.mutations";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));


vi.mock("@/server/database/db", () => ({
    get db() { return dbContext.db; },
}));


describe("import reads & mutations", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;

        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        for (const id of [42, 43, 44, 45]) {
            db.insert(user).values({
                id,
                emailVerified: true,
                name: `import-user-${id}`,
                updatedAt: "2024-01-01 00:00:00",
                createdAt: "2024-01-01 00:00:00",
                email: `import-user-${id}@example.com`,
            }).run();
        }
    });

    afterEach(() => {
        sqlite.close();
    });

    it("allows only one active job per user", () => {
        const activeJob = importMutations.createJob(42, "mylists");

        expect(() => importMutations.createJob(42, "mylists")).toThrow();
        expect(importReads.findActiveJobForUser(42)).toMatchObject({
            id: activeJob.id,
            status: ImportJobStatus.PARSING,
        });

        importMutations.markJobFailed(activeJob.id, "Invalid file");

        expect(importMutations.createJob(42, "mylists")).toMatchObject({
            userId: 42,
            status: ImportJobStatus.PARSING,
        });
    });

    it("atomically claims only the oldest queued job while no job is processing", () => {
        const firstJob = importMutations.createJob(42, "mylists");
        const secondJob = importMutations.createJob(43, "mylists");
        importMutations.markJobQueued(firstJob.id, 0, 0);
        importMutations.markJobQueued(secondJob.id, 0, 0);

        const claimedJob = importMutations.claimNextQueuedJob();

        expect(claimedJob).toMatchObject({
            id: firstJob.id,
            status: ImportJobStatus.PROCESSING,
        });

        expect(claimedJob?.startedAt).toBeTruthy();
        expect(importMutations.claimNextQueuedJob()).toBeNull();

        db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED })
            .where(eq(importJobs.id, firstJob.id))
            .run();

        expect(importMutations.claimNextQueuedJob()).toMatchObject({
            id: secondJob.id,
            status: ImportJobStatus.PROCESSING,
        });
    });

    it("requeues interrupted jobs immediately and only resets unfinished processing items", () => {
        const job = importMutations.createJob(42, "mylists");
        importMutations.insertParsedItems(job.id, [createItem(2), createItem(3), createItem(4)]);
        importMutations.markJobQueued(job.id, 3, 0);
        importMutations.claimNextQueuedJob();

        const queuedItems = importReads.getQueuedItemsForProcessingJob(job.id);
        importMutations.markItemsProcessing(job.id, [queuedItems[0].id, queuedItems[1].id]);
        importMutations.settleProcessingItems(job.id, [{
            itemId: queuedItems[0].id,
            matchedMediaId: 101,
            status: ImportItemStatus.COMPLETED,
        }]);
        importMutations.incrementJobCounters(job.id, {
            failedCount: 0,
            skippedCount: 0,
            existingCount: 0,
            completedCount: 1,
            processedCount: 1,
        });

        db.update(importJobs)
            .set({
                error: "Worker stopped",
                updatedAt: sql`datetime('now')`,
            })
            .where(eq(importJobs.id, job.id))
            .run();

        const requeuedJobs = importMutations.requeueInterruptedJobs();

        expect(requeuedJobs).toHaveLength(1);
        expect(requeuedJobs[0]).toMatchObject({
            id: job.id,
            error: null,
            startedAt: null,
            status: ImportJobStatus.QUEUED,
            completedCount: 1,
            processedCount: 1,
        });

        const storedItems = db
            .select()
            .from(importItems)
            .where(eq(importItems.jobId, job.id))
            .orderBy(importItems.rowNumber)
            .all();

        expect(storedItems.map(item => item.status)).toEqual([
            ImportItemStatus.COMPLETED,
            ImportItemStatus.QUEUED,
            ImportItemStatus.QUEUED,
        ]);
    });

    it("finds jobs and items only for their owner and counts processing and earlier queued jobs", () => {
        const processingJob = importMutations.createJob(42, "mylists");
        const earlierQueuedJob = importMutations.createJob(43, "mylists");
        const targetJob = importMutations.createJob(44, "mylists");

        importMutations.markJobQueued(processingJob.id, 0, 0);
        importMutations.markJobQueued(earlierQueuedJob.id, 0, 0);

        const queuedTarget = importMutations.markJobQueued(targetJob.id, 0, 0)!;
        db.update(importJobs)
            .set({ status: ImportJobStatus.PROCESSING })
            .where(eq(importJobs.id, processingJob.id))
            .run();

        expect(importReads.getImportJob(44, targetJob.id)).toMatchObject({
            job: { id: targetJob.id },
            jobsAhead: 2,
        });
        expect(() => importReads.getImportJob(999, targetJob.id)).toThrow(RpcNotFoundError);
        expect(importReads.getUserJobItems(44, targetJob.id, { page: 1, perPage: 25, filter: "issues" }))
            .toMatchObject({ items: [], total: 0 });
        expect(() => importReads.getUserJobItems(999, targetJob.id)).toThrow(RpcNotFoundError);
        expect(importReads.countJobsAhead(queuedTarget)).toBe(2);
    });

    it.each([ImportJobStatus.QUEUED, ImportJobStatus.FAILED])("deletes only owned %s jobs and cascades their items before a processor can claim them", status => {
        const job = importMutations.createJob(42, "mylists");
        importMutations.insertParsedItems(job.id, [createItem(2)]);
        if (status === ImportJobStatus.QUEUED) importMutations.markJobQueued(job.id, 1, 0);
        else importMutations.markJobFailed(job.id, "Invalid file");

        expect(() => importMutations.deleteImportJob(999, job.id)).toThrow(RpcNotFoundError);
        expect(db.select().from(importItems).where(eq(importItems.jobId, job.id)).all()).toHaveLength(1);
        expect(importMutations.deleteImportJob(42, job.id)).toEqual({ id: job.id });

        expect(db.select().from(importJobs).where(eq(importJobs.id, job.id)).all()).toHaveLength(0);
        expect(db.select().from(importItems).where(eq(importItems.jobId, job.id)).all()).toHaveLength(0);
        expect(importMutations.claimNextQueuedJob()).toBeNull();
        expect(importReads.findActiveJobForUser(42)).toBeUndefined();
        expect(importMutations.createJob(42, "mylists")).toMatchObject({ status: ImportJobStatus.PARSING });
    });

    it("preserves a job and its rows if processing starts after the user's last status check", () => {
        const job = importMutations.createJob(42, "mylists");
        importMutations.insertParsedItems(job.id, [createItem(2)]);
        importMutations.markJobQueued(job.id, 1, 0);
        expect(importReads.findJobForUser(job.id, 42)).toMatchObject({ status: ImportJobStatus.QUEUED });

        importMutations.claimNextQueuedJob();
        const beforeJobs = db.select().from(importJobs).all();
        const beforeItems = db.select().from(importItems).all();
        expect(importMutations.deleteQueuedOrTerminalJob(job.id, 42)).toBeNull();
        expect(() => importMutations.deleteImportJob(999, job.id)).toThrow(RpcNotFoundError);
        expect(() => importMutations.deleteImportJob(42, job.id)).toThrow("already started processing");

        expect(db.select().from(importJobs).all()).toEqual(beforeJobs);
        expect(db.select().from(importItems).all()).toEqual(beforeItems);
        expect(importReads.findJobForUser(job.id, 42)).toMatchObject({ status: ImportJobStatus.PROCESSING });
    });

    it("deletes expired finished jobs and cascades items while preserving recent and active jobs", () => {
        const expiredCompleted = importMutations.createJob(42, "letterboxd");
        const expiredFailed = importMutations.createJob(43, "imdb");
        const recentCompleted = importMutations.createJob(44, "goodreads");
        const oldQueued = importMutations.createJob(45, "steam");

        for (const job of [expiredCompleted, expiredFailed, recentCompleted, oldQueued]) {
            importMutations.insertParsedItems(job.id, [createItem(1)]);
        }

        importMutations.markJobFailed(expiredFailed.id, "Invalid file");
        importMutations.markJobQueued(oldQueued.id, 1, 0);

        db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED, finishedAt: sql`datetime('now', '-31 days')` })
            .where(eq(importJobs.id, expiredCompleted.id))
            .run();
        db.update(importJobs)
            .set({ finishedAt: sql`datetime('now', '-45 days')` })
            .where(eq(importJobs.id, expiredFailed.id))
            .run();
        db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED, finishedAt: sql`datetime('now', '-5 days')` })
            .where(eq(importJobs.id, recentCompleted.id))
            .run();
        db.update(importJobs)
            .set({ createdAt: sql`datetime('now', '-40 days')`, updatedAt: sql`datetime('now', '-40 days')` })
            .where(eq(importJobs.id, oldQueued.id))
            .run();

        expect(importMutations.deleteExpiredFinishedJobs(30)).toBe(2);

        const remainingJobIds = db.select({ id: importJobs.id }).from(importJobs).all().map((job) => job.id);
        const remainingItemJobIds = db.select({ jobId: importItems.jobId }).from(importItems).all().map((item) => item.jobId);

        expect(remainingJobIds).toEqual([recentCompleted.id, oldQueued.id]);
        expect(remainingItemJobIds).toEqual([recentCompleted.id, oldQueued.id]);
    });

    it("resolves an unmatched item manually, updates job counters, and promotes completed_with_errors to completed", () => {
        const job = importMutations.createJob(42, "letterboxd");
        importMutations.insertParsedItems(job.id, [
            createItem(1, { mediaType: "tv", status: ImportItemStatus.SKIPPED, statusReason: "TV API match is ambiguous" }),
        ]);
        importMutations.markJobQueued(job.id, 1, 0, 1);
        db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED_WITH_ERRORS, finishedAt: sql`datetime('now')` })
            .where(eq(importJobs.id, job.id))
            .run();

        const [item] = db.select().from(importItems).where(eq(importItems.jobId, job.id)).all();
        const updatedJob = importMutations.resolveUnresolvedItem({
            jobId: job.id,
            itemId: item.id,
            matchedMediaId: 555,
            statusReason: "Matched manually",
            resolvedMediaType: MediaType.ANIME,
            previousStatus: ImportItemStatus.SKIPPED,
            nextStatus: ImportItemStatus.COMPLETED,
        });

        expect(updatedJob).toMatchObject({
            status: ImportJobStatus.COMPLETED,
            completedCount: 1,
            existingCount: 0,
            skippedCount: 0,
            failedCount: 0,
        });

        const [resolvedItem] = db.select().from(importItems).where(eq(importItems.id, item.id)).all();
        expect(resolvedItem).toMatchObject({
            matchedMediaId: 555,
            mediaType: MediaType.ANIME,
            status: ImportItemStatus.COMPLETED,
            statusReason: "Matched manually",
        });
    });
});


const createItem = (rowNumber: number, overrides: Partial<ParsedImportItem> = {}): ParsedImportItem => ({
    rowNumber,
    statusReason: null,
    releaseDate: "2024",
    externalApiId: null,
    externalApiSource: null,
    name: `Movie ${rowNumber}`,
    mediaType: MediaType.MOVIES,
    status: ImportItemStatus.QUEUED,
    payload: { status: "Completed" },
    ...overrides,
});
