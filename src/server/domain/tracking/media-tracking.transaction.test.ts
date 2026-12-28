import Database from "bun:sqlite";
import {getTableName} from "drizzle-orm";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import * as schema from "@/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import * as mediaTrackingService from "@/server/domain/tracking/media-tracking.service";
import * as updateHistoryReads from "@/server/domain/tracking/update-history.reads";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));


vi.mock("@/server/database/db", () => ({
    get db() { return dbContext.db; },
}));


describe.each([MediaType.MOVIES, MediaType.SERIES])("%s tracking transactions", (mediaType) => {
    let sqlite: Database;
    const action = { userId: 1, mediaId: 1, mediaType };

    const snapshot = () => ({
        movies: dbContext.db.select().from(schema.moviesList).all(),
        series: dbContext.db.select().from(schema.seriesList).all(),
        settings: dbContext.db.select().from(schema.userMediaSettings).all(),
        statsHistory: dbContext.db.select().from(schema.userMediaStatsHistory).all(),
        activity: dbContext.db.select().from(schema.userMediaMonthlyActivity).all(),
        updates: dbContext.db.select().from(schema.userMediaUpdate).all(),
    });

    beforeEach(() => {
        sqlite = new Database(":memory:");
        const db = createDrizzleClient(sqlite);
        dbContext.db = db;
        migrateDatabase(db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        db.insert(schema.user).values({
            id: 1, name: "transaction-user", email: "transaction@example.com", emailVerified: true,
            createdAt: "2025-01-01 00:00:00", updatedAt: "2025-01-01 00:00:00",
        }).run();
        db.insert(schema.userMediaSettings).values({ userId: 1, mediaType, active: true }).run();
        db.insert(schema.movies).values({ id: 1, apiId: 1, name: "Movie", duration: 120, imageCover: "movie.jpg" }).run();
        db.insert(schema.series).values({ id: 1, apiId: 1, name: "Series", duration: 30, imageCover: "series.jpg", totalSeasons: 1, totalEpisodes: 8 }).run();
        db.insert(schema.seriesEpisodesPerSeason).values({ mediaId: 1, season: 1, episodes: 8 }).run();
    });

    afterEach(() => sqlite.close());

    if (mediaType === MediaType.SERIES) {
        it("applies each quick increment to the latest saved progress and combines the full feed range", () => {
            const continueAction = { ...action, mediaType: MediaType.SERIES };
            mediaTrackingService.addMediaToList({ ...action, status: Status.IN_PROGRESS });

            expect(mediaTrackingService.continueUserMedia(continueAction)).toMatchObject({ completed: false, item: { currentEpisode: 2 } });
            expect(mediaTrackingService.continueUserMedia(continueAction)).toMatchObject({ completed: false, item: { currentEpisode: 3 } });

            // A details edit in another tab must become the starting point for the next click.
            mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.TV, currentEpisode: 7 } });
            expect(mediaTrackingService.continueUserMedia(continueAction)).toEqual({ completed: true, item: null });

            const history = updateHistoryReads.getUserMediaHistory(action.userId, action.mediaType, action.mediaId);
            expect(history.slice(0, 2)).toMatchObject([
                { updateType: UpdateType.STATUS, payload: { old_value: Status.IN_PROGRESS, new_value: Status.COMPLETED } },
                { updateType: UpdateType.TV, payload: { old_value: [1, 1], new_value: [1, 8] } },
            ]);
            expect(snapshot().settings[0]).toMatchObject({ totalSpecific: 8, timeSpent: 240 });

            const saved = snapshot();
            expect(mediaTrackingService.continueUserMedia(continueAction)).toEqual({ completed: false, item: null });
            expect(snapshot()).toEqual(saved);
        });

        it("leaves paused, missing, and another user's media unchanged when a stale card is clicked", () => {
            const continueAction = { ...action, mediaType: MediaType.SERIES };
            mediaTrackingService.addMediaToList({ ...action, status: Status.ON_HOLD });
            const saved = snapshot();

            expect(mediaTrackingService.continueUserMedia(continueAction)).toEqual({ completed: false, item: null });
            expect(mediaTrackingService.continueUserMedia({ ...continueAction, userId: 2 })).toEqual({ completed: false, item: null });
            expect(snapshot()).toEqual(saved);

            mediaTrackingService.removeMediaFromList(action);
            const removed = snapshot();
            expect(mediaTrackingService.continueUserMedia(continueAction)).toEqual({ completed: false, item: null });
            expect(snapshot()).toEqual(removed);
        });

        it("records final progress before completion with one statistics and activity contribution", () => {
            mediaTrackingService.addMediaToList({ ...action, status: Status.IN_PROGRESS });
            mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.TV, currentEpisode: 4 } });
            const result = mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.TV, currentSeason: 1, currentEpisode: 8 } });

            expect(result.userMedia).toMatchObject({ status: Status.COMPLETED, currentEpisode: 8, total: 8 });
            const saved = snapshot();
            expect(saved.settings[0]).toMatchObject({ totalSpecific: 8, timeSpent: 240, statusCounts: { [Status.IN_PROGRESS]: 0, [Status.COMPLETED]: 1 } });
            expect(saved.activity).toHaveLength(1);
            expect(saved.activity[0]).toMatchObject({ progressGained: 8, hadCompletion: true });
            const history = updateHistoryReads.getUserMediaHistory(action.userId, action.mediaType, action.mediaId);
            expect(history).toHaveLength(3);
            expect(history.slice(0, 2)).toMatchObject([
                { updateType: UpdateType.STATUS, payload: { old_value: Status.IN_PROGRESS, new_value: Status.COMPLETED } },
                { updateType: UpdateType.TV, payload: { old_value: [1, 1], new_value: [1, 8] } },
            ]);
        });

        it("rolls back final progress as well when the completion feed entry fails", () => {
            mediaTrackingService.addMediaToList({ ...action, status: Status.IN_PROGRESS });
            mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.TV, currentEpisode: 7 } });
            const before = snapshot();
            sqlite.run(`CREATE TRIGGER fail_completion BEFORE INSERT ON ${getTableName(schema.userMediaUpdate)}
                WHEN NEW.update_type = 'status'
                BEGIN SELECT RAISE(ABORT, 'completion failure'); END`);

            expect(() => mediaTrackingService.continueUserMedia({ ...action, mediaType: MediaType.SERIES })).toThrow();
            expect(snapshot()).toEqual(before);
        });

        it("keeps the progress and completion on the selected backlog date", () => {
            mediaTrackingService.addMediaToList({ ...action, status: Status.IN_PROGRESS });
            mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.TV, currentEpisode: 8, loggedAt: "2025-05-20" } });
            const history = updateHistoryReads.getUserMediaHistory(action.userId, action.mediaType, action.mediaId);
            expect(history).toHaveLength(2);
            expect(history.every(entry => entry.timestamp === "2025-05-20 12:00:00")).toBe(true);
            expect(snapshot().activity.find(entry => entry.monthBucket === "2025-05")).toMatchObject({ progressGained: 7, hadCompletion: true });
        });
    }

    it("commits the list, statistics, activity, and history together", () => {
        const added = mediaTrackingService.addMediaToList({ ...action, status: Status.COMPLETED });
        expect(added.status).toBe(Status.COMPLETED);
        const saved = snapshot();
        expect(saved.settings[0].totalEntries).toBe(1);
        expect(saved.statsHistory).toHaveLength(1);
        expect(saved.activity).toHaveLength(1);
        expect(saved.updates).toHaveLength(1);
        expect(saved.movies.length + saved.series.length).toBe(1);
    });

    it("rolls back every earlier write when the final history insert fails", () => {
        const before = snapshot();
        sqlite.run(`CREATE TRIGGER fail_history BEFORE INSERT ON ${getTableName(schema.userMediaUpdate)}
            BEGIN SELECT RAISE(ABORT, 'history failure'); END`);

        expect(() => mediaTrackingService.addMediaToList({ ...action, status: Status.COMPLETED })).toThrow();
        expect(snapshot()).toEqual(before);
    });

    it("restores an existing list entry and all derived records after an update fails", () => {
        mediaTrackingService.addMediaToList({ ...action, status: Status.PLANNED });
        const before = snapshot();
        sqlite.run(`CREATE TRIGGER fail_history BEFORE INSERT ON ${getTableName(schema.userMediaUpdate)}
            BEGIN SELECT RAISE(ABORT, 'history failure'); END`);

        expect(() => mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.STATUS, status: Status.COMPLETED } })).toThrow();
        expect(snapshot()).toEqual(before);
    });

    it("restores the list and statistics when removing activity fails", () => {
        mediaTrackingService.addMediaToList({ ...action, status: Status.COMPLETED });
        const before = snapshot();
        sqlite.run(`CREATE TRIGGER fail_activity BEFORE DELETE ON ${getTableName(schema.userMediaMonthlyActivity)}
            BEGIN SELECT RAISE(ABORT, 'activity failure'); END`);

        expect(() => mediaTrackingService.removeMediaFromList(action)).toThrow();
        expect(snapshot()).toEqual(before);
    });
});
