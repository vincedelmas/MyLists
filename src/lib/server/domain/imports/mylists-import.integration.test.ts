import Database from "bun:sqlite";
import {eq} from "drizzle-orm";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import * as schema from "@/lib/server/database/schema";
import {ImportItemStatus, ImportJobStatus, MediaType, Status, UpdateType} from "@/lib/utils/enums";
import {setupMediaModule} from "@/lib/server/core/container/media.module";
import {setupImportModule} from "@/lib/server/core/container/import.module";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {ImportRepository} from "./import.repository";
import {drainImportJobs} from "./import-drain";
import {formatMyListsJsonExport, MYLISTS_FORMAT_ERROR} from "./mylists-format";
import {ProviderRequestError} from "@/lib/server/api-providers/api/provider-error";
import {ImportJobProcessor} from "./import-job.processor";
import {ImportService} from "./import.service";


const context = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));

// Exercise the real transaction implementation against a disposable database.
vi.mock("@/lib/server/database/db", () => ({ get db() { return context.db; } }));


const toJson = (items: Record<string, unknown>[], source?: string) => JSON.stringify({
    ...formatMyListsJsonExport(items),
    ...(source ? { source } : {}),
});


describe.each(Object.values(MediaType))("current MyLists %s JSON export/import", mediaType => {
    let sqlite: Database;
    let mediaModule: ReturnType<typeof setupMediaModule>;
    let importModule: ReturnType<typeof setupImportModule>;
    let imports: ReturnType<typeof setupImportModule>["services"];
    let exported: Record<string, any>;
    let externalCall: ReturnType<typeof vi.fn>;
    const { mediaTable, listTable } = getServerMediaDefinition(mediaType).repository.tables;

    beforeEach(async () => {
        sqlite = new Database(":memory:");
        context.db = createDrizzleClient(sqlite);
        migrateDatabase(context.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        context.db.insert(schema.user).values([42, 43, 44].map(id => ({
            id, name: `import-user-${id}`, email: `import-${id}@example.com`, emailVerified: true,
            createdAt: "2024-01-01 00:00:00", updatedAt: "2024-01-01 00:00:00",
        }))).run();

        context.db.insert(mediaTable).values({
            id: 100, apiId: mediaType === MediaType.BOOKS ? "book-100" : 100,
            name: 'A title, with "quotes" and é', imageCover: "test.jpg", releaseDate: "2024-01-01",
            duration: 100, totalSeasons: 1, totalEpisodes: 8, pages: 200, chapters: 40,
        } as any).run();

        context.db.insert(listTable).values({
            id: 10, userId: 42, mediaId: 100, status: Status.COMPLETED,
            rating: 8, favorite: true, comment: 'First line, "quoted"\nSecond line: 日本語',
            redo: 1, total: mediaType === MediaType.BOOKS ? 400 : mediaType === MediaType.MANGA ? 80
                : mediaType === MediaType.MOVIES ? 2 : 16,
            currentSeason: 1, currentEpisode: 8, actualPage: 200, currentChapter: 40,
            playtime: 120, platform: "PC", achievementsUnlocked: 12, achievementsTotal: 40,
            customTitle: 'A title, with "quotes" and é', customPages: 200,
            customReleaseDate: "2024-01-01",
        } as any).run();

        if (mediaType === MediaType.SERIES || mediaType === MediaType.ANIME) {
            const episodes = mediaType === MediaType.SERIES ? schema.seriesEpisodesPerSeason : schema.animeEpisodesPerSeason;
            const seasons = mediaType === MediaType.SERIES ? schema.seriesListSeasons : schema.animeListSeasons;
            context.db.insert(episodes).values({ mediaId: 100, season: 1, episodes: 8 }).run();
            context.db.insert(seasons).values({ listId: 10, season: 1, redo: 1, rating: 8 }).run();
        }

        mediaModule = setupMediaModule();
        externalCall = vi.fn().mockRejectedValue(new Error("Provider unavailable"));
        const provider = {
            search: externalCall,
            findTvByImdbId: externalCall,
            classifyTvByApiId: externalCall,
            findMovieIdsByImdbId: externalCall,
            findGameIdsBySteamAppIds: externalCall,
            storeFromExternal: externalCall,
            storeBatchFromExternal: externalCall,
        };
        importModule = setupImportModule(mediaModule, {
            registries: { externalProviders: { get: () => provider }, ingestionServices: { get: () => provider } },
        } as any);
        imports = importModule.services;
        [exported] = await mediaModule.services[mediaType].exportMediaList(42);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        sqlite.close();
    });

    it("exports, uploads, processes and re-exports list data without overwriting existing entries", async () => {
        const json = toJson([exported, exported]);
        const job = await imports.imports.createImportJob(43, json);
        expect(job).toMatchObject({ status: ImportJobStatus.QUEUED, totalCount: 2, failedCount: 0, source: "mylists" });

        await expect(drainImportJobs(imports.importProcessor)).resolves.toEqual({ processedJobs: 1, failedJobs: 0, userIds: [43] });
        const { job: finished } = await imports.imports.getImportJob(43, job.id);
        expect(finished).toMatchObject({ status: ImportJobStatus.COMPLETED, completedCount: 1, existingCount: 1, processedCount: 2 });

        const restored = await mediaModule.services[mediaType].exportMediaList(43);
        expect(restored).toHaveLength(1);
        expect(restored[0]).toEqual(exported);
        expect(externalCall).not.toHaveBeenCalled();

        const changed = { ...exported, rating: 1, comment: "Must not overwrite" };
        const secondJob = await imports.imports.createImportJob(43, toJson([changed]));
        await drainImportJobs(imports.importProcessor);
        expect((await imports.imports.getImportJob(43, secondJob.id)).job).toMatchObject({
            status: ImportJobStatus.COMPLETED, completedCount: 0, existingCount: 1, processedCount: 1,
        });
        expect(await mediaModule.services[mediaType].exportMediaList(43)).toEqual(restored);
        expect((await mediaModule.services[mediaType].exportMediaList(42))[0]).toEqual(exported);
    });

    if (mediaType === MediaType.MOVIES) {
        it("imports an all-in-one multi-media JSON file in a single job", async () => {
            context.db.insert(schema.games).values({
                id: 200, apiId: 900, steamApiId: "1145360", name: "Hades", imageCover: "hades.jpg", releaseDate: "2020-09-17",
            }).run();
            context.db.insert(schema.anime).values({
                id: 300, apiId: 1429, name: "Attack on Titan", imageCover: "aot.jpg", releaseDate: "2013-04-07",
                duration: 24, totalSeasons: 1, totalEpisodes: 25,
            }).run();
            context.db.insert(schema.animeEpisodesPerSeason).values({ mediaId: 300, season: 1, episodes: 25 }).run();

            const mixedJson = toJson([
                exported,
                { mediaType: MediaType.GAMES, steamAppId: "1145360", mediaName: "Hades", status: Status.COMPLETED, playtime: 600, platform: "PC" },
                { mediaType: "tv", mediaName: "Attack on Titan", releaseDate: "2013", status: Status.COMPLETED, rating: 9.5 },
            ], "imdb");

            const job = await imports.imports.createImportJob(43, mixedJson);
            expect(job).toMatchObject({ status: ImportJobStatus.QUEUED, totalCount: 3, failedCount: 0, source: "imdb" });

            await expect(drainImportJobs(imports.importProcessor)).resolves.toEqual({ processedJobs: 1, failedJobs: 0, userIds: [43] });
            expect((await imports.imports.getImportJob(43, job.id)).job).toMatchObject({
                status: ImportJobStatus.COMPLETED, completedCount: 3, processedCount: 3,
            });
            expect(await mediaModule.services.movies.exportMediaList(43)).toHaveLength(1);
            expect(await mediaModule.services.games.exportMediaList(43)).toMatchObject([{ externalApiId: "900", playtime: 600, platform: "PC" }]);
            expect(await mediaModule.services.anime.exportMediaList(43)).toMatchObject([{
                externalApiId: "1429",
                firstWatchProgress: 25,
                seasons: [{ season: 1, redo: 0, rating: 9.5 }],
            }]);
            expect(externalCall).not.toHaveBeenCalled();
        });

        it("keeps each import module's matchers bound to its own providers", async () => {
            externalCall.mockResolvedValue(100);
            const otherExternalCall = vi.fn().mockResolvedValue(100);
            const otherProvider = { storeFromExternal: otherExternalCall };
            const otherModule = setupImportModule(mediaModule, {
                registries: { externalProviders: { get: () => otherProvider }, ingestionServices: { get: () => otherProvider } },
            } as any);

            const first = await imports.imports.createImportJob(43, toJson([{ ...exported, externalApiId: "101" }]));
            await expect(imports.importProcessor.processNextJob()).resolves.toMatchObject({
                id: first.id, status: ImportJobStatus.COMPLETED, completedCount: 1,
            });
            expect(externalCall).toHaveBeenCalledOnce();
            expect(otherExternalCall).not.toHaveBeenCalled();

            const second = await otherModule.services.imports.createImportJob(44, toJson([{ ...exported, externalApiId: "102" }]));
            await expect(otherModule.services.importProcessor.processNextJob()).resolves.toMatchObject({
                id: second.id, status: ImportJobStatus.COMPLETED, completedCount: 1,
            });
            expect(externalCall).toHaveBeenCalledOnce();
            expect(otherExternalCall).toHaveBeenCalledOnce();
        });

        it("preserves local matches during a provider pause, processes other jobs, and resumes unfinished rows", async () => {
            const error = new ProviderRequestError("Provider paused", {
                provider: "test-provider", statusCode: 429, kind: "quota", retryAt: Date.now() + 86_400_000,
            });
            externalCall.mockRejectedValue(error);
            const paused = await imports.imports.createImportJob(43, toJson([exported, { ...exported, externalApiId: "101" }]));
            const other = await imports.imports.createImportJob(44, toJson([exported]));

            await expect(drainImportJobs(imports.importProcessor)).resolves.toEqual({ processedJobs: 2, failedJobs: 0, userIds: [43, 44] });
            expect(externalCall).toHaveBeenCalledOnce();
            const pausedJob = (await imports.imports.getImportJob(43, paused.id)).job;
            expect(pausedJob).toMatchObject({ status: ImportJobStatus.QUEUED, completedCount: 1, failedCount: 0, error: "Provider paused" });
            expect(pausedJob.nextAttemptAt).toBeTruthy();
            expect((await imports.imports.getImportJob(44, other.id)).job.status).toBe(ImportJobStatus.COMPLETED);
            expect(context.db.select().from(schema.importItems).where(eq(schema.importItems.jobId, paused.id)).all().map(row => row.status))
                .toEqual([ImportItemStatus.COMPLETED, ImportItemStatus.QUEUED]);

            // A fresh processor must respect the persisted pause, including during crash recovery.
            const resumedProcessor = new ImportJobProcessor(new ImportService(ImportRepository), importModule.registries.importMatcher);
            await resumedProcessor.requeueInterruptedJobs();
            await expect(resumedProcessor.processNextJob()).resolves.toBeNull();
            context.db.update(schema.importJobs).set({ nextAttemptAt: "2000-01-01 00:00:00" }).where(eq(schema.importJobs.id, paused.id)).run();
            externalCall.mockResolvedValue(100);

            await expect(resumedProcessor.processNextJob()).resolves.toMatchObject({
                id: paused.id, status: ImportJobStatus.COMPLETED, completedCount: 1, existingCount: 1, error: null, nextAttemptAt: null,
            });
            expect(externalCall).toHaveBeenCalledTimes(2);
            expect(context.db.select().from(listTable).where(eq(listTable.userId, 43)).all()).toHaveLength(1);
        });

        it("imports and retries without creating Activity or Media Feed entries or changing existing history", async () => {
            context.db.insert(schema.userMediaMonthlyActivity).values({
                userId: 43, mediaId: 99, mediaType, monthBucket: "2024-01",
                progressGained: 1, hadCompletion: true, redoGained: 0,
            }).run();
            context.db.insert(schema.userMediaUpdate).values({
                userId: 43, mediaId: 99, mediaType, mediaName: "Existing manual activity", updateType: UpdateType.STATUS,
                payload: { old_value: null, new_value: Status.COMPLETED },
            }).run();
            const activitiesBefore = context.db.select().from(schema.userMediaMonthlyActivity).all();
            const feedBefore = context.db.select().from(schema.userMediaUpdate).all();

            for (let attempt = 0; attempt < 2; attempt++) {
                const job = await imports.imports.createImportJob(43, toJson([exported]));
                await drainImportJobs(imports.importProcessor);
                expect((await imports.imports.getImportJob(43, job.id)).job.status).toBe(ImportJobStatus.COMPLETED);
                expect(await mediaModule.services[mediaType].exportMediaList(43)).toHaveLength(1);
                expect(context.db.select().from(schema.userMediaMonthlyActivity).all()).toEqual(activitiesBefore);
                expect(context.db.select().from(schema.userMediaUpdate).all()).toEqual(feedBefore);
            }
        });

        it("rolls back the whole upload if saving its rows fails", async () => {
            const insert = ImportRepository.insertParsedItems;
            vi.spyOn(ImportRepository, "insertParsedItems").mockImplementation((jobId, items) => {
                insert(jobId, items);
                throw new Error("Simulated database failure after insert");
            });
            await expect(imports.imports.createImportJob(43, toJson([exported])))
                .rejects.toThrow("The import could not be saved. Please try again.");
            expect(context.db.select().from(schema.importJobs).all()).toEqual([]);
            expect(context.db.select().from(schema.importItems).all()).toEqual([]);
        });

        it("accepts only one simultaneous upload per user and rolls back the rejected upload", async () => {
            const json = toJson([exported]);
            const results = await Promise.allSettled([
                imports.imports.createImportJob(43, json),
                imports.imports.createImportJob(43, json),
            ]);
            expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
            const rejected = results.find(result => result.status === "rejected");
            expect(rejected?.reason.message).toBe("You already have an import in progress. Wait for it to finish before starting another.");
            expect(context.db.select().from(schema.importJobs).all()).toHaveLength(1);
            expect(context.db.select().from(schema.importItems).all()).toHaveLength(1);
        });

        it("serializes simultaneous drains without importing jobs twice", async () => {
            const json = toJson([exported]);
            const jobs = await Promise.all([43, 44].map(userId => imports.imports.createImportJob(userId, json)));
            const results = await Promise.all([
                drainImportJobs(imports.importProcessor),
                drainImportJobs(imports.importProcessor),
            ]);
            expect(results.reduce((total, result) => total + result.processedJobs, 0)).toBe(2);
            for (const job of jobs) {
                expect((await imports.imports.getImportJob(job.userId, job.id)).job).toMatchObject({
                    status: ImportJobStatus.COMPLETED, completedCount: 1, processedCount: 1,
                });
                expect(await mediaModule.services.movies.exportMediaList(job.userId)).toHaveLength(1);
            }
        });

        it("paginates admin history across users, filters jobs and reports processing duration without queue time", async () => {
            const jobs = context.db.insert(schema.importJobs).values([
                { userId: 42, status: ImportJobStatus.COMPLETED, startedAt: "2024-01-01 00:02:00", finishedAt: "2024-01-01 00:03:05" },
                { userId: 43, status: ImportJobStatus.FAILED, error: MYLISTS_FORMAT_ERROR, finishedAt: "2024-01-01 00:00:01" },
                { userId: 44, status: ImportJobStatus.QUEUED },
            ].map(job => ({ ...job, source: "mylists", createdAt: "2024-01-01 00:00:00" }))).returning().all();

            const first = await imports.imports.getJobsForAdmin({ perPage: 2 });
            expect(first).toMatchObject({ total: 3, pages: 2, page: 1 });
            expect(first.items.map(job => job.id)).toEqual([jobs[2].id, jobs[1].id]);
            expect(first.items.map(job => job.processingDurationMs)).toEqual([null, null]);
            expect(first.items[1].error).toBe(MYLISTS_FORMAT_ERROR);

            const second = await imports.imports.getJobsForAdmin({ perPage: 2, page: 2 });
            expect(second.items).toHaveLength(1);
            expect(second.items[0]).toMatchObject({ username: "import-user-42", processingDurationMs: 65_000 });
            expect((await imports.imports.getJobsForAdmin({ status: ImportJobStatus.QUEUED })).items.map(job => job.id)).toEqual([jobs[2].id]);
            expect((await imports.imports.getJobsForAdmin({ search: "user-43" })).items.map(job => job.id)).toEqual([jobs[1].id]);
            expect((await imports.imports.getJobsForAdmin({ search: String(jobs[0].id) })).items.map(job => job.id)).toEqual([jobs[0].id]);
            expect((await imports.imports.getJobsForAdmin({ search: "user-43", status: ImportJobStatus.COMPLETED })).total).toBe(0);
            expect((await imports.imports.getJobsForAdmin({ search: "' OR 1=1 --" })).total).toBe(0);
        });

        it("shows row issues for the selected admin job across users without mixing jobs", async () => {
            const invalidJson = toJson([{ ...exported, status: "invalid status" }]);
            const first = await imports.imports.createImportJob(43, invalidJson);
            const second = await imports.imports.createImportJob(44, invalidJson);
            const firstIssues = await imports.imports.getIssuesForAdmin(first.id);
            const secondIssues = await imports.imports.getIssuesForAdmin(second.id);
            expect(firstIssues).toMatchObject({ total: 1, pages: 1 });
            expect(firstIssues.items[0]).toMatchObject({ rowNumber: 1, statusReason: expect.stringContaining("Allowed statuses are: Completed, Planned") });
            expect(firstIssues.items[0].id).not.toBe(secondIssues.items[0].id);
        });

        it("recovers an interrupted import after list insertion without overwriting data or double-counting", async () => {
            const job = await imports.imports.createImportJob(43, toJson([exported]));
            const crash = new Error("Simulated interruption after list insertion");
            vi.spyOn(imports.imports, "applyItemOutcomes").mockRejectedValueOnce(crash);
            vi.spyOn(imports.imports, "markProcessingJobFailed").mockRejectedValueOnce(crash);
            await expect(drainImportJobs(imports.importProcessor)).rejects.toBe(crash);
            expect(await mediaModule.services.movies.exportMediaList(43)).toHaveLength(1);
            expect((await imports.imports.getImportJob(43, job.id)).job.status).toBe(ImportJobStatus.PROCESSING);

            imports.importProcessor.requeueInterruptedJobs();
            await drainImportJobs(imports.importProcessor);
            expect((await imports.imports.getImportJob(43, job.id)).job).toMatchObject({
                status: ImportJobStatus.COMPLETED, completedCount: 0, existingCount: 1, processedCount: 1,
            });
            expect((await mediaModule.services.movies.exportMediaList(43))[0]).toEqual(exported);
        });
    }
});
