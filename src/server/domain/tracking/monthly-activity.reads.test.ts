import {beforeEach, describe, expect, it, vi} from "bun:test";
import {books, booksGenre, booksList, user, userMediaMonthlyActivity, userMediaSettings} from "@/server/database/schema";
import {getActiveTestDb, setupTestDb} from "@/server/database/test-db";
import {seedMediaTags} from "@/server/domain/media/tag-test-utils";
import {ActivityKind, MediaType, Status} from "@/shared/utils/enums";
import * as monthlyActivityReads from "@/server/domain/tracking/monthly-activity.reads";
import * as monthlyActivityMutations from "@/server/domain/tracking/monthly-activity.mutations";


vi.mock("@/server/database/db", () => ({ getDb: () => getActiveTestDb() }));


describe("monthly activity reads & mutations", () => {
    const dbContext = setupTestDb();

    beforeEach(() => {
        const { db } = dbContext;

        db.insert(user).values({
            id: 1,
            emailVerified: true,
            name: "monthly-user",
            email: "monthly@example.com",
            updatedAt: "2026-01-01 00:00:00",
            createdAt: "2026-01-01 00:00:00",
        }).run();
        db.insert(userMediaSettings).values({
            userId: 1,
            active: true,
            mediaType: MediaType.BOOKS,
        }).run();
    });

    it("aggregates progress, completion, and multiple redo contributions in one month", () => {
        const base = {
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            activityDate: "2026-06-10T12:00:00.000Z",
        };

        monthlyActivityMutations.addContribution({
            ...base,
            progressGained: 50,
            hadCompletion: true,
            redoGained: 0,
        });
        monthlyActivityMutations.addContribution({
            ...base,
            progressGained: 0,
            hadCompletion: false,
            redoGained: 2,
        });
        monthlyActivityMutations.addContribution({
            ...base,
            activityDate: "2026-06-05T12:00:00.000Z",
            progressGained: 25,
            hadCompletion: false,
            redoGained: 0,
        });

        const [row] = dbContext.db.select().from(userMediaMonthlyActivity).all();
        expect(row).toMatchObject({
            monthBucket: "2026-06",
            progressGained: 75,
            hadCompletion: true,
            redoGained: 2,
            lastActivityAt: "2026-06-10T12:00:00.000Z",
        });
    });

    it("consolidates yearly summaries before pagination, converts occurrences, and enforces hidden visibility", () => {
        const { db } = dbContext;
        db.insert(books).values([
            { id: 10, apiId: "b10", name: "Yearly book", pages: 200, imageCover: "cover.jpg" },
            { id: 11, apiId: "b11", name: "Other book", pages: 150, imageCover: "other.jpg" },
        ]).run();
        db.insert(userMediaMonthlyActivity).values([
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
        ]).run();

        const firstPage = monthlyActivityReads.getPaginatedYearlyActivities(1, {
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

        const secondPage = monthlyActivityReads.getPaginatedYearlyActivities(1, {
            page: 2,
            perPage: 1,
            startMonth: "2026-01",
            endMonth: "2026-12",
        });

        expect(secondPage.items).toHaveLength(1);
        expect(secondPage.items[0]).toMatchObject({ mediaId: 11, progressGained: 20 });

        const yearlyView = monthlyActivityReads.getMonthlyActivity(1, {
            year: 2026,
            month: 1,
            page: 1,
            search: "",
            view: "year",
            hiddenOnly: false,
            activeTab: MediaType.BOOKS,
            activityKind: ActivityKind.ALL,
            sorting: "latest",
        });
        expect(yearlyView.items[0]).toMatchObject({
            mediaName: "Yearly book",
            progressGained: 100,
            redoGained: 3,
            timeGained: 170,
        });
        expect(yearlyView.items[0].occurrences).toMatchObject([
            { monthBucket: "2026-08", timeGained: 102, hadCompletion: true },
            { monthBucket: "2026-01", timeGained: 68, hadCompletion: false },
        ]);

        const hiddenFilters = {
            year: 2026,
            month: 1,
            page: 1,
            search: "",
            view: "year" as const,
            hiddenOnly: true,
            activeTab: "all" as const,
            activityKind: ActivityKind.ALL,
            sorting: "latest" as const,
        };
        expect(() => monthlyActivityReads.getMonthlyActivity(1, hiddenFilters, false)).toThrow(
            "Hidden activity is only available to the profile owner",
        );
        expect(monthlyActivityReads.getMonthlyActivity(1, hiddenFilters, true)).toMatchObject({ items: [], total: 0 });
    });

    it("merges every contribution when moving activity to another month", () => {
        const { db } = dbContext;
        const [june] = db.insert(userMediaMonthlyActivity).values({
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            monthBucket: "2026-06",
            progressGained: 40,
            hadCompletion: true,
            redoGained: 1,
        }).returning().all();
        db.insert(userMediaMonthlyActivity).values({
            userId: 1,
            mediaId: 10,
            mediaType: MediaType.BOOKS,
            monthBucket: "2026-07",
            progressGained: 10,
            hadCompletion: false,
            redoGained: 2,
        }).run();

        monthlyActivityMutations.updateMonthlyActivity(1, june.id, {
            lastActivityAt: "2026-07-20T12:00:00.000Z",
        });

        const rows = db.select().from(userMediaMonthlyActivity).all();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            monthBucket: "2026-07",
            progressGained: 50,
            hadCompletion: true,
            redoGained: 3,
        });
    });

    it("excludes inactive media lists from recap activity and media types", () => {
        const { db } = dbContext;
        db.insert(userMediaMonthlyActivity).values([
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
        ]).run();

        const activeActivities = monthlyActivityReads.getYearRecapActivities(1, 2026);
        const activeMediaTypes = monthlyActivityReads.getYearRecapMediaTypes(1, 2026);

        expect(activeActivities).toHaveLength(1);
        expect(activeActivities[0]).toMatchObject({ mediaId: 10, progressGained: 120 });
        expect(activeMediaTypes).toEqual([MediaType.BOOKS]);

        db.update(userMediaSettings).set({ active: false }).run();

        const activities = monthlyActivityReads.getYearRecapActivities(1, 2026);
        const mediaTypes = monthlyActivityReads.getYearRecapMediaTypes(1, 2026);

        expect(activities).toHaveLength(0);
        expect(mediaTypes).toEqual([]);
    });

    it("returns recap media types in canonical ALL_MEDIA_TYPES display order", () => {
        const { db } = dbContext;
        db.insert(userMediaSettings).values([
            { userId: 1, active: true, mediaType: MediaType.ANIME },
            { userId: 1, active: true, mediaType: MediaType.GAMES },
            { userId: 1, active: true, mediaType: MediaType.MOVIES },
            { userId: 1, active: true, mediaType: MediaType.SERIES },
        ]).run();
        db.insert(userMediaMonthlyActivity).values([
            { userId: 1, mediaId: 1, mediaType: MediaType.GAMES, monthBucket: "2026-01", progressGained: 60 },
            { userId: 1, mediaId: 2, mediaType: MediaType.ANIME, monthBucket: "2026-02", progressGained: 1 },
            { userId: 1, mediaId: 3, mediaType: MediaType.SERIES, monthBucket: "2026-03", progressGained: 1 },
            { userId: 1, mediaId: 4, mediaType: MediaType.BOOKS, monthBucket: "2026-04", progressGained: 50 },
            { userId: 1, mediaId: 5, mediaType: MediaType.MOVIES, monthBucket: "2026-05", progressGained: 1 },
        ]).run();

        expect(monthlyActivityReads.getYearRecapMediaTypes(1, 2026)).toEqual([
            MediaType.SERIES,
            MediaType.ANIME,
            MediaType.MOVIES,
            MediaType.BOOKS,
            MediaType.GAMES,
        ]);
    });

    it("filters monthly activity by shared browse filters and exposes static filter options", () => {
        const { db } = dbContext;
        db.insert(books).values([
            { id: 10, apiId: "b10", name: "Incremental Book", pages: 200, imageCover: "10.jpg" },
            { id: 11, apiId: "b11", name: "Other Book", pages: 150, imageCover: "11.jpg" },
        ]).run();
        db.insert(booksList).values([
            { userId: 1, mediaId: 10, status: Status.COMPLETED, favorite: true, rating: 9, customTitle: "Incremental Book", customPages: 200 },
            { userId: 1, mediaId: 11, status: Status.IN_PROGRESS, favorite: false, rating: 6, customTitle: "Other Book", customPages: 150 },
        ]).run();
        db.insert(booksGenre).values([
            { mediaId: 10, name: "Fantasy" },
            { mediaId: 11, name: "History" },
        ]).run();
        seedMediaTags(db, MediaType.BOOKS, [
            { userId: 1, mediaId: 10, name: "incremental" },
            { userId: 1, mediaId: 10, name: "2026-fav" },
            { userId: 1, mediaId: 11, name: "incremental" },
        ]);
        db.insert(userMediaMonthlyActivity).values([
            { userId: 1, mediaType: MediaType.BOOKS, mediaId: 10, monthBucket: "2026-06", progressGained: 100 },
            { userId: 1, mediaType: MediaType.BOOKS, mediaId: 11, monthBucket: "2026-06", progressGained: 50 },
        ]).run();

        const bothTags = monthlyActivityReads.getPaginatedMonthlyActivities(1, {
            startMonth: "2026-06",
            endMonth: "2026-06",
            status: [Status.COMPLETED],
            mediaFilters: { books: { tags: ["incremental", "2026-fav"], tagsMatch: "all" } },
        });
        expect(bothTags.items.map(item => item.mediaId)).toEqual([10]);

        const options = monthlyActivityReads.getMonthlyActivityFilterOptions(1, {
            year: 2026,
            month: 6,
            view: "month",
            hiddenOnly: false,
        });
        expect(options.mediaFilters.books?.genres).toEqual(["Fantasy", "History"]);
        expect(options.mediaFilters.books?.tags).toEqual(["2026-fav", "incremental"]);
    });
});
