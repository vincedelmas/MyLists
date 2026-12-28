import Database from "bun:sqlite";
import {eq} from "drizzle-orm";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import * as schema from "@/server/database/schema";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import type {UpdateUserMedia} from "@/shared/schemas/user-media.schema";
import {allocateActivityCorrection} from "@/shared/utils/media/activity";
import * as mediaTrackingService from "./media-tracking.service";
import * as monthlyActivityMutations from "./monthly-activity.mutations";


const context = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));
vi.mock("@/server/database/db", () => ({ get db() { return context.db; } }));


describe("progress corrections", () => {
    let sqlite: Database;
    const action = { userId: 1, mediaId: 1, mediaType: MediaType.BOOKS };
    const progress = (actualPage: number, loggedAt?: string, activityCorrection?: UpdateUserMedia["activityCorrection"]) =>
        mediaTrackingService.updateUserMedia({ ...action, payload: { type: UpdateType.PAGE, actualPage, loggedAt }, activityCorrection });
    const activities = () => context.db.select().from(schema.userMediaMonthlyActivity).all();
    const snapshot = () => ({
        list: context.db.select().from(schema.booksList).all(),
        stats: context.db.select().from(schema.userMediaSettings).all(),
        activity: activities(),
        history: context.db.select().from(schema.userMediaUpdate).all(),
        statsHistory: context.db.select().from(schema.userMediaStatsHistory).all(),
    });
    const preview = (actualPage: number, choice?: UpdateUserMedia["activityCorrection"], loggedAt?: string) => {
        try { progress(actualPage, loggedAt, choice); }
        catch (error) {
            if (error instanceof monthlyActivityMutations.ActivityCorrectionRequired) return error.preview;
            throw error;
        }
        throw new Error("Expected a correction preview");
    };

    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-09-18T12:00:00Z"));
        sqlite = new Database(":memory:");
        context.db = createDrizzleClient(sqlite);
        migrateDatabase(context.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        context.db.insert(schema.user).values({ id: 1, name: "reader", email: "reader@example.com", emailVerified: true, createdAt: "2025-01-01", updatedAt: "2025-01-01" }).run();
        context.db.insert(schema.userMediaSettings).values([MediaType.BOOKS, MediaType.GAMES].map(mediaType => ({ userId: 1, mediaType, active: true }))).run();
        context.db.insert(schema.books).values({ id: 1, apiId: "book", name: "Book", pages: 500, imageCover: "book.jpg" }).run();
        context.db.insert(schema.games).values({ id: 1, apiId: 1, name: "Game", imageCover: "game.jpg" }).run();
        mediaTrackingService.addMediaToList({ ...action, status: Status.IN_PROGRESS });
    });

    afterEach(() => { sqlite.close(); vi.useRealTimers(); });

    it("previews an older correction without committing changes, then applies the confirmed month", () => {
        progress(120, "2026-08-20");
        const before = snapshot();
        const plan = preview(100);
        expect(snapshot()).toEqual(before);
        expect(allocateActivityCorrection(plan).changes).toMatchObject([{ monthBucket: "2026-08", progressRemoved: 20 }]);
        progress(100, undefined, { version: plan.version });
        expect(activities()).toMatchObject([{ monthBucket: "2026-08", progressGained: 100, lastActivityAt: before.activity[0].lastActivityAt }]);
    });

    it("spreads a larger correction over months without negative totals or empty activity cards", () => {
        progress(120, "2026-08-20");
        progress(130);
        const plan = preview(100);
        expect(allocateActivityCorrection(plan).changes).toMatchObject([
            { monthBucket: "2026-09", progressRemoved: 10 }, { monthBucket: "2026-08", progressRemoved: 20 },
        ]);
        progress(100, undefined, { version: plan.version });
        expect(activities()).toMatchObject([{ monthBucket: "2026-08", progressGained: 100 }]);
        expect(activities()).toHaveLength(1);
    });

    it("requires a fresh preview after a manual activity edit or concurrent progress change", () => {
        progress(120, "2026-08-20");
        const plan = preview(100);
        monthlyActivityMutations.updateMonthlyActivity(1, plan.months[0].id, { progressGained: 110 });
        const before = snapshot();
        const fresh = preview(100, { version: plan.version });
        expect(fresh.version).not.toBe(plan.version);
        expect(snapshot()).toEqual(before);
        progress(130, "2026-08-20");
        const changed = snapshot();
        expect(preview(100, { version: fresh.version }).progressRemoved).toBe(30);
        expect(snapshot()).toEqual(changed);
    });

    it("preserves hidden activity and completion flags when correcting its progress", () => {
        progress(120);
        monthlyActivityMutations.updateMonthlyActivity(1, activities()[0].id, { hidden: true, hadCompletion: true });
        const before = activities()[0];
        progress(0);
        expect(activities()).toEqual([{ ...before, progressGained: 0 }]);
    });

    it("rolls back the correction along with progress when history writing fails", () => {
        progress(120);
        const before = snapshot();
        sqlite.run("CREATE TRIGGER fail_history BEFORE INSERT ON user_media_update BEGIN SELECT RAISE(ABORT, 'history failure'); END");
        expect(() => progress(100)).toThrow(expect.objectContaining({ cause: expect.objectContaining({ message: "history failure" }) }));
        expect(snapshot()).toEqual(before);
    });

    it("uses minutes for game corrections and keeps other media untouched", () => {
        progress(120);
        const game = { ...action, mediaType: MediaType.GAMES };
        mediaTrackingService.addMediaToList({ ...game, status: Status.IN_PROGRESS });
        mediaTrackingService.updateUserMedia({ ...game, payload: { type: UpdateType.PLAYTIME, playtime: 120 } });
        mediaTrackingService.updateUserMedia({ ...game, payload: { type: UpdateType.PLAYTIME, playtime: 100 } });
        expect(activities().map(row => [row.mediaType, row.progressGained])).toEqual([[MediaType.BOOKS, 120], [MediaType.GAMES, 100]]);
        expect(context.db.select().from(schema.gamesList).where(eq(schema.gamesList.userId, 1)).get()?.playtime).toBe(100);
    });
});
