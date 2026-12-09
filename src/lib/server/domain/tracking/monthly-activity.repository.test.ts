import Database from "bun:sqlite";

import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {books, booksGenre, booksList, user, userMediaMonthlyActivity, userMediaSettings} from "@/lib/server/database/schema";
import {seedMediaTags} from "@/lib/server/domain/media/tag-test-utils";
import {MediaType, Status} from "@/lib/utils/enums";

const dbContext = vi.hoisted(() => ({ db: undefined as any }));


vi.mock("@/lib/server/database/async-storage", () => ({
    getDbClient: () => dbContext.db,
}));


const {MonthlyActivityRepository} = await import(
    "@/lib/server/domain/tracking/monthly-activity.repository"
);


describe("MonthlyActivityRepository", () => {
    let sqlite: Database;
    let db: SQLiteBunDatabase;

    beforeEach(async () => {
        sqlite = new Database(":memory:");
        db = createDrizzleClient(sqlite);
        dbContext.db = db;

        migrateDatabase(db, {migrationsFolder: "./drizzle"});
        sqlite.run("PRAGMA foreign_keys = ON");

        await db.insert(user).values({
            id: 1,
            emailVerified: true,
            name: "monthly-user",
            email: "monthly@example.com",
            updatedAt: "2026-01-01 00:00:00",
            createdAt: "2026-01-01 00:00:00",
        });
        await db.insert(userMediaSettings).values({
            userId: 1,
            active: true,
            mediaType: MediaType.BOOKS,
        });
    });

    afterEach(() => {
        sqlite.close();
        dbContext.db = undefined;
    });

    it("aggregates progress, completion, and multiple redo contributions in one month", async () => {
        const base = {
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            activityDate: "2026-06-10T12:00:00.000Z",
        };

        await MonthlyActivityRepository.addContribution({
            ...base,
            progressGained: 50,
            hadCompletion: true,
            redoGained: 0,
        });
        await MonthlyActivityRepository.addContribution({
            ...base,
            progressGained: 0,
            hadCompletion: false,
            redoGained: 2,
        });
        await MonthlyActivityRepository.addContribution({
            ...base,
            activityDate: "2026-06-05T12:00:00.000Z",
            progressGained: 25,
            hadCompletion: false,
            redoGained: 0,
        });

        const [row] = await db.select().from(userMediaMonthlyActivity);
        expect(row).toMatchObject({
            monthBucket: "2026-06",
            progressGained: 75,
            hadCompletion: true,
            redoGained: 2,
            lastActivityAt: "2026-06-10T12:00:00.000Z",
        });
    });

    it("consolidates yearly summaries before pagination and keeps their occurrences", async () => {
        await db.insert(userMediaMonthlyActivity).values([
            {
                userId: 1,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-01",
                lastActivityAt: "2026-01-10T12:00:00.000Z",
                progressGained: 40,
                redoGained: 1,
            },
            {
                userId: 1,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-08",
                lastActivityAt: "2026-08-10T12:00:00.000Z",
                progressGained: 60,
                hadCompletion: true,
                redoGained: 2,
            },
            {
                userId: 1,
                mediaId: 11,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-06",
                lastActivityAt: "2026-06-10T12:00:00.000Z",
                progressGained: 20,
            },
        ]);

        const firstPage = await MonthlyActivityRepository.getPaginatedYearlyActivities(1, {
            page: 1,
            perPage: 1,
            startMonth: "2026-01",
            endMonth: "2026-12",
        });

        expect(firstPage).toMatchObject({ total: 2, page: 1, pages: 2, perPage: 1 });
        expect(firstPage.items).toHaveLength(1);
        expect(firstPage.items[0]).toMatchObject({
            mediaId: 10,
            progressGained: 100,
            redoGained: 3,
            hadCompletion: true,
            lastActivityAt: "2026-08-10T12:00:00.000Z",
        });
        expect(firstPage.items[0].occurrences.map((row) => row.monthBucket)).toEqual(["2026-08", "2026-01"]);

        const secondPage = await MonthlyActivityRepository.getPaginatedYearlyActivities(1, {
            page: 2,
            perPage: 1,
            startMonth: "2026-01",
            endMonth: "2026-12",
        });

        expect(secondPage.items).toHaveLength(1);
        expect(secondPage.items[0]).toMatchObject({ mediaId: 11, progressGained: 20 });
    });

    it("merges every contribution when moving activity to another month", async () => {
        const [june] = await db.insert(userMediaMonthlyActivity).values({
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            monthBucket: "2026-06",
            progressGained: 40,
            hadCompletion: true,
            redoGained: 1,
        }).returning();
        await db.insert(userMediaMonthlyActivity).values({
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            monthBucket: "2026-07",
            progressGained: 10,
            hadCompletion: false,
            redoGained: 2,
        });

        await MonthlyActivityRepository.updateMonthlyActivity(1, june.id, {
            lastActivityAt: "2026-07-20T12:00:00.000Z",
        });

        const rows = await db.select().from(userMediaMonthlyActivity);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            monthBucket: "2026-07",
            progressGained: 50,
            hadCompletion: true,
            redoGained: 3,
        });
    });

    it("excludes inactive media lists from recap activity and media types", async () => {
        await db.insert(userMediaMonthlyActivity).values([
            {
                userId: 1,
                mediaId: 10,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-02",
                progressGained: 120,
            },
            {
                userId: 1,
                mediaId: 11,
                mediaType: MediaType.BOOKS,
                monthBucket: "2026-03",
                progressGained: 80,
                hidden: true,
            },
            {
                userId: 1,
                mediaId: 12,
                mediaType: MediaType.BOOKS,
                monthBucket: "2025-12",
                progressGained: 0,
                hadCompletion: true,
            },
            {
                userId: 1,
                mediaId: 13,
                mediaType: MediaType.BOOKS,
                monthBucket: "2027-01",
                progressGained: 50,
            },
        ]);

        const activeActivities = await MonthlyActivityRepository.getYearRecapActivities(1, 2026);
        const activeMediaTypes = await MonthlyActivityRepository.getYearRecapMediaTypes(1, 2026);

        expect(activeActivities).toHaveLength(1);
        expect(activeActivities[0]).toMatchObject({ mediaId: 10, progressGained: 120 });
        expect(activeMediaTypes).toEqual([MediaType.BOOKS]);

        await db.update(userMediaSettings).set({ active: false });

        const activities = await MonthlyActivityRepository.getYearRecapActivities(1, 2026);
        const mediaTypes = await MonthlyActivityRepository.getYearRecapMediaTypes(1, 2026);

        expect(activities).toHaveLength(0);
        expect(mediaTypes).toEqual([]);
    });

    it("filters monthly activity by shared browse filters and exposes static filter options", async () => {
        await db.insert(books).values([
            { id: 10, apiId: "b10", name: "Incremental Book", pages: 200, imageCover: "10.jpg" },
            { id: 11, apiId: "b11", name: "Other Book", pages: 150, imageCover: "11.jpg" },
        ]);
        await db.insert(booksList).values([
            { userId: 1, mediaId: 10, status: Status.COMPLETED, favorite: true, rating: 9, customTitle: "Incremental Book", customPages: 200 },
            { userId: 1, mediaId: 11, status: Status.IN_PROGRESS, favorite: false, rating: 6, customTitle: "Other Book", customPages: 150 },
        ]);
        await db.insert(booksGenre).values([
            { mediaId: 10, name: "Fantasy" },
            { mediaId: 11, name: "History" },
        ]);
        seedMediaTags(db, MediaType.BOOKS, [
            { userId: 1, mediaId: 10, name: "incremental" },
            { userId: 1, mediaId: 10, name: "2026-fav" },
            { userId: 1, mediaId: 11, name: "incremental" },
        ]);
        await db.insert(userMediaMonthlyActivity).values([
            { userId: 1, mediaType: MediaType.BOOKS, mediaId: 10, monthBucket: "2026-06", progressGained: 100 },
            { userId: 1, mediaType: MediaType.BOOKS, mediaId: 11, monthBucket: "2026-06", progressGained: 50 },
        ]);

        const bothTags = await MonthlyActivityRepository.getPaginatedMonthlyActivities(1, {
            startMonth: "2026-06",
            endMonth: "2026-06",
            status: [Status.COMPLETED],
            mediaFilters: { books: { tags: ["incremental", "2026-fav"], tagsMatch: "all" } },
        });
        expect(bothTags.items.map(item => item.mediaId)).toEqual([10]);

        const options = MonthlyActivityRepository.getActivityFilterOptions(1, [MediaType.BOOKS], {
            startMonth: "2026-06", endMonth: "2026-06",
        });
        expect(options.mediaFilters.books?.genres).toEqual([{ name: "Fantasy" }, { name: "History" }]);
        expect(options.mediaFilters.books?.tags).toEqual([{ name: "2026-fav" }, { name: "incremental" }]);
    });
});
