import {eq, sql} from "drizzle-orm";
import Database from "bun:sqlite";
import {importItems, importJobs, user} from "@/lib/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {ParsedImportItem} from "@/lib/types/imports.types";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {ImportItemStatus, ImportJobStatus, MediaType} from "@/lib/utils/enums";


const dbContext = vi.hoisted(() => ({ db: undefined as any }));


vi.mock("@/lib/server/database/db", () => ({
    get db() { return dbContext.db; },
}));


const { ImportRepository } = await import("@/lib/server/domain/imports/import.repository");

describe("ImportRepository", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(async () => {
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;

        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        for (const id of [42, 43, 44, 45]) {
            await db.insert(user).values({
                id,
                emailVerified: true,
                name: `import-user-${id}`,
                updatedAt: "2024-01-01 00:00:00",
                createdAt: "2024-01-01 00:00:00",
                email: `import-user-${id}@example.com`,
            });
        }
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
    });

    it("allows only one active job per user", async () => {
        const activeJob = await ImportRepository.createJob(42, "mylists");

        expect(() => ImportRepository.createJob(42, "mylists")).toThrow();
        await expect(ImportRepository.findActiveJobForUser(42)).resolves.toMatchObject({
            id: activeJob.id,
            status: ImportJobStatus.PARSING,
        });

        await ImportRepository.markJobFailed(activeJob.id, "Invalid file");

        expect(ImportRepository.createJob(42, "mylists")).toMatchObject({
            userId: 42,
            status: ImportJobStatus.PARSING,
        });
    });

    it("atomically claims only the oldest queued job while no job is processing", async () => {
        const firstJob = await ImportRepository.createJob(42, "mylists");
        const secondJob = await ImportRepository.createJob(43, "mylists");
        await ImportRepository.markJobQueued(firstJob.id, 0, 0);
        await ImportRepository.markJobQueued(secondJob.id, 0, 0);

        const claimedJob = await ImportRepository.claimNextQueuedJob();

        expect(claimedJob).toMatchObject({
            id: firstJob.id,
            status: ImportJobStatus.PROCESSING,
        });

        expect(claimedJob?.startedAt).toBeTruthy();
        await expect(ImportRepository.claimNextQueuedJob()).resolves.toBeNull();

        await db
            .update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED })
            .where(eq(importJobs.id, firstJob.id));

        await expect(ImportRepository.claimNextQueuedJob()).resolves.toMatchObject({
            id: secondJob.id,
            status: ImportJobStatus.PROCESSING,
        });
    });

    it("requeues interrupted jobs immediately and only resets unfinished processing items", async () => {
        const job = await ImportRepository.createJob(42, "mylists");
        await ImportRepository.insertParsedItems(job.id, [createItem(2), createItem(3), createItem(4)]);
        await ImportRepository.markJobQueued(job.id, 3, 0);
        await ImportRepository.claimNextQueuedJob();

        const queuedItems = await ImportRepository.getQueuedItemsForProcessingJob(job.id);
        await ImportRepository.markItemsProcessing(job.id, [queuedItems[0].id, queuedItems[1].id]);
        await ImportRepository.settleProcessingItems(job.id, [{
            itemId: queuedItems[0].id,
            matchedMediaId: 101,
            status: ImportItemStatus.COMPLETED,
        }]);
        await ImportRepository.incrementJobCounters(job.id, {
            failedCount: 0,
            skippedCount: 0,
            existingCount: 0,
            completedCount: 1,
            processedCount: 1,
        });

        await db
            .update(importJobs)
            .set({
                error: "Worker stopped",
                updatedAt: sql`datetime('now')`,
            })
            .where(eq(importJobs.id, job.id));

        const requeuedJobs = ImportRepository.requeueInterruptedJobs();

        expect(requeuedJobs).toHaveLength(1);
        expect(requeuedJobs[0]).toMatchObject({
            id: job.id,
            error: null,
            startedAt: null,
            status: ImportJobStatus.QUEUED,
            completedCount: 1,
            processedCount: 1,
        });

        const storedItems = await db
            .select()
            .from(importItems)
            .where(eq(importItems.jobId, job.id))
            .orderBy(importItems.rowNumber);

        expect(storedItems.map(item => item.status)).toEqual([
            ImportItemStatus.COMPLETED,
            ImportItemStatus.QUEUED,
            ImportItemStatus.QUEUED,
        ]);
    });

it("finds jobs only for their owner and counts processing and earlier queued jobs", async () => {
        const processingJob = await ImportRepository.createJob(42, "mylists");
        const earlierQueuedJob = await ImportRepository.createJob(43, "mylists");
        const targetJob = await ImportRepository.createJob(44, "mylists");

        await ImportRepository.markJobQueued(processingJob.id, 0, 0);
        await ImportRepository.markJobQueued(earlierQueuedJob.id, 0, 0);

        const queuedTarget = await ImportRepository.markJobQueued(targetJob.id, 0, 0);
        await db.update(importJobs)
            .set({ status: ImportJobStatus.PROCESSING })
            .where(eq(importJobs.id, processingJob.id));

        await expect(ImportRepository.findJobForUser(targetJob.id, 44)).resolves.toMatchObject({ id: targetJob.id });
        await expect(ImportRepository.findJobForUser(targetJob.id, 999)).resolves.toBeUndefined();
        await expect(ImportRepository.countJobsAhead(queuedTarget)).resolves.toBe(2);
    });

it.each([ImportJobStatus.QUEUED, ImportJobStatus.FAILED])("deletes only owned %s jobs and cascades their items before a processor can claim them", async status => {
        const job = await ImportRepository.createJob(42, "mylists");
        await ImportRepository.insertParsedItems(job.id, [createItem(2)]);
        if (status === ImportJobStatus.QUEUED) await ImportRepository.markJobQueued(job.id, 1, 0);
        else await ImportRepository.markJobFailed(job.id, "Invalid file");

        await expect(ImportRepository.deleteQueuedOrTerminalJob(job.id, 999)).resolves.toBeNull();
        expect(await db.select().from(importItems).where(eq(importItems.jobId, job.id))).toHaveLength(1);
        await expect(ImportRepository.deleteQueuedOrTerminalJob(job.id, 42)).resolves.toEqual({ id: job.id });

        expect(await db.select().from(importJobs).where(eq(importJobs.id, job.id))).toHaveLength(0);
        expect(await db.select().from(importItems).where(eq(importItems.jobId, job.id))).toHaveLength(0);
        await expect(ImportRepository.claimNextQueuedJob()).resolves.toBeNull();
        await expect(ImportRepository.findActiveJobForUser(42)).resolves.toBeUndefined();
        expect(ImportRepository.createJob(42, "mylists")).toMatchObject({ status: ImportJobStatus.PARSING });
    });

    it("preserves a job and its rows if processing starts after the user's last status check", async () => {
        const job = await ImportRepository.createJob(42, "mylists");
        await ImportRepository.insertParsedItems(job.id, [createItem(2)]);
        await ImportRepository.markJobQueued(job.id, 1, 0);
        await expect(ImportRepository.findJobForUser(job.id, 42)).resolves.toMatchObject({ status: ImportJobStatus.QUEUED });

        await ImportRepository.claimNextQueuedJob();
        const beforeJobs = await db.select().from(importJobs);
        const beforeItems = await db.select().from(importItems);
        await expect(ImportRepository.deleteQueuedOrTerminalJob(job.id, 42)).resolves.toBeNull();

        expect(await db.select().from(importJobs)).toEqual(beforeJobs);
        expect(await db.select().from(importItems)).toEqual(beforeItems);
        await expect(ImportRepository.findJobForUser(job.id, 42)).resolves.toMatchObject({ status: ImportJobStatus.PROCESSING });
    });

    it("deletes expired finished jobs and cascades items while preserving recent and active jobs", async () => {
        const expiredCompleted = ImportRepository.createJob(42, "letterboxd");
        const expiredFailed = ImportRepository.createJob(43, "imdb");
        const recentCompleted = ImportRepository.createJob(44, "goodreads");
        const oldQueued = ImportRepository.createJob(45, "steam");

        for (const job of [expiredCompleted, expiredFailed, recentCompleted, oldQueued]) {
            ImportRepository.insertParsedItems(job.id, [createItem(1)]);
        }

        ImportRepository.markJobFailed(expiredFailed.id, "Invalid file");
        ImportRepository.markJobQueued(oldQueued.id, 1, 0);

        await db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED, finishedAt: sql`datetime('now', '-31 days')` })
            .where(eq(importJobs.id, expiredCompleted.id));
        await db.update(importJobs)
            .set({ finishedAt: sql`datetime('now', '-45 days')` })
            .where(eq(importJobs.id, expiredFailed.id));
        await db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED, finishedAt: sql`datetime('now', '-5 days')` })
            .where(eq(importJobs.id, recentCompleted.id));
        await db.update(importJobs)
            .set({ createdAt: sql`datetime('now', '-40 days')`, updatedAt: sql`datetime('now', '-40 days')` })
            .where(eq(importJobs.id, oldQueued.id));

        await expect(ImportRepository.deleteExpiredFinishedJobs(30)).resolves.toBe(2);

        const remainingJobIds = (await db.select({ id: importJobs.id }).from(importJobs)).map((job) => job.id);
        const remainingItemJobIds = (await db.select({ jobId: importItems.jobId }).from(importItems)).map((item) => item.jobId);

        expect(remainingJobIds).toEqual([recentCompleted.id, oldQueued.id]);
        expect(remainingItemJobIds).toEqual([recentCompleted.id, oldQueued.id]);
    });

    it("resolves an unmatched item manually, updates job counters, and promotes completed_with_errors to completed", async () => {
        const job = ImportRepository.createJob(42, "letterboxd");
        ImportRepository.insertParsedItems(job.id, [
            createItem(1, { mediaType: "tv", status: ImportItemStatus.SKIPPED, statusReason: "TV API match is ambiguous" }),
        ]);
        ImportRepository.markJobQueued(job.id, 1, 0, 1);
        await db.update(importJobs)
            .set({ status: ImportJobStatus.COMPLETED_WITH_ERRORS, finishedAt: sql`datetime('now')` })
            .where(eq(importJobs.id, job.id));

        const [item] = await db.select().from(importItems).where(eq(importItems.jobId, job.id));
        const updatedJob = ImportRepository.resolveUnresolvedItem({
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

        const [resolvedItem] = await db.select().from(importItems).where(eq(importItems.id, item.id));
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
