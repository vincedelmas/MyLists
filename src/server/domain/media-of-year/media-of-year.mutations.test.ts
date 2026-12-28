import Database from "bun:sqlite";
import {MediaType, Status} from "@/shared/utils/enums";
import * as schema from "@/server/database/schema";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";


const state = vi.hoisted(() => ({
    db: undefined as unknown as SQLiteBunDatabase,
    releaseAvailable: true,
    ownedMedia: new Set<string>(),
    mediaCatalog: new Map<string, { id: number; name: string; imageCover: string; rating: number | null; duration: number | null; favorite: boolean | null; releaseDate: string | null }>(),
}));

vi.mock("@/server/database/db", () => ({
    get db() { return state.db; },
}));
vi.mock("@/server/env", () => ({ serverEnv: { VITE_BASE_URL: "http://localhost:3000", UPLOADS_DIR_NAME: "static" } }));
vi.mock("@/server/domain/year-recap/year-recap.reads", () => ({
    getReleaseStatus: (year: number) => ({
        year,
        mode: "automatic" as const,
        isAvailable: state.releaseAvailable,
        automaticReleaseAt: `${year}-12-20T00:00:00.000Z`,
    }),
}));
vi.mock("@/server/domain/media/media.registries", () => ({
    getMediaModule: (mediaType: MediaType) => ({
        service: {
            findUserMedia: (_userId: number, mediaId: number) =>
                state.ownedMedia.has(`${mediaType}:${mediaId}`) ? { status: Status.COMPLETED } : null,
        },
    }),
    resolveMonthlyActivityMedia: (activities: { mediaId: number; mediaType: MediaType }[]) => {
        const byType = new Map<MediaType, Map<number, NonNullable<ReturnType<typeof state.mediaCatalog.get>>>>();
        for (const { mediaId, mediaType } of activities) {
            const found = state.mediaCatalog.get(`${mediaType}:${mediaId}`);
            if (!found) continue;
            const map = byType.get(mediaType) ?? new Map();
            map.set(mediaId, found);
            byType.set(mediaType, map);
        }
        return byType;
    },
}));


const mediaOfYearReads = await import("@/server/domain/media-of-year/media-of-year.reads");
const mediaOfYearMutations = await import("@/server/domain/media-of-year/media-of-year.mutations");


describe("media of the year", () => {
    let sqlite: Database;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        state.db = createDrizzleClient(sqlite);
        migrateDatabase(state.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        state.db.insert(schema.user).values({
            id: 1,
            name: "alice",
            email: "alice@example.com",
            emailVerified: true,
            createdAt: "2025-01-01 00:00:00",
            updatedAt: "2025-01-01 00:00:00",
        }).run();

        state.db.insert(schema.userMediaSettings).values([
            { userId: 1, mediaType: MediaType.MOVIES, active: true },
            { userId: 1, mediaType: MediaType.SERIES, active: true },
            { userId: 1, mediaType: MediaType.GAMES, active: false },
        ]).run();

        state.releaseAvailable = true;
        state.ownedMedia = new Set(["movies:1", "movies:2", "series:10", "games:99"]);
        state.mediaCatalog = new Map([
            ["movies:1", { id: 1, name: "Conclave", imageCover: "/conclave.webp", rating: 9.5, duration: 120, favorite: true, releaseDate: "2024-10-25" }],
            ["movies:2", { id: 2, name: "Edge of Tomorrow", imageCover: "/edge.webp", rating: 9.0, duration: 113, favorite: false, releaseDate: "2014-05-27" }],
            ["series:10", { id: 10, name: "11.22.63", imageCover: "/112263.jpg", rating: 9.0, duration: 50, favorite: true, releaseDate: "2016-02-15" }],
            ["games:99", { id: 99, name: "Sephiria", imageCover: "/sephiria.webp", rating: 8.5, duration: null, favorite: false, releaseDate: "2026-03-01" }],
        ]);
    });

    afterEach(() => {
        sqlite.close();
    });

    it("gates the current year on Year Recap release status while allowing past-year backfill", () => {
        state.releaseAvailable = false;
        const now = new Date("2026-06-15T00:00:00.000Z");

        expect(() => mediaOfYearMutations.saveYearPicks(1, 2026, [
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: true, blurb: null },
        ], now)).toThrow("unlocks alongside");

        const backfilled = mediaOfYearMutations.saveYearPicks(1, 2025, [
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: true, blurb: "Great rewatch" },
        ], now);

        expect(backfilled).toEqual({ year: 2025, count: 1 });
        expect(mediaOfYearReads.getYearPicks(1, 2025)).toHaveLength(1);
    });

    it("floats the crowned Overall winner to slot #1 and preserves order of remaining picks", () => {
        const now = new Date("2026-12-22T00:00:00.000Z");
        mediaOfYearMutations.saveYearPicks(1, 2026, [
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: false, blurb: "First non-overall" },
            { mediaId: 10, mediaType: MediaType.SERIES, isOverall: true, blurb: "Crowned pick" },
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: false, blurb: "" },
        ], now);

        const saved = mediaOfYearReads.getYearPicks(1, 2026);
        expect(saved.map((item) => ({ id: item.mediaId, pos: item.position, overall: item.isOverall, blurb: item.blurb }))).toEqual([
            { id: 10, pos: 0, overall: true, blurb: "Crowned pick" },
            { id: 2, pos: 1, overall: false, blurb: "First non-overall" },
            { id: 1, pos: 2, overall: false, blurb: null },
        ]);
    });

    it("blocks new picks from inactive media types but preserves previously saved picks if a type is later deactivated", () => {
        const now = new Date("2026-12-22T00:00:00.000Z");

        expect(() => mediaOfYearMutations.saveYearPicks(1, 2026, [
            { mediaId: 99, mediaType: MediaType.GAMES, isOverall: false, blurb: null },
        ], now)).toThrow("active media types");

        // Pre-existing saved pick from before Games was deactivated
        mediaOfYearMutations.replaceYearPicks(1, 2025, [
            { mediaId: 99, mediaType: MediaType.GAMES, position: 0, isOverall: true, blurb: "Old pick" },
        ]);

        mediaOfYearMutations.saveYearPicks(1, 2025, [
            { mediaId: 99, mediaType: MediaType.GAMES, isOverall: true, blurb: "Still allowed to edit" },
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: false, blurb: null },
        ], now);

        const updated = mediaOfYearReads.getYearPicks(1, 2025);
        expect(updated.map((i) => i.mediaId)).toEqual([99, 1]);
    });

    it("clears picks and re-indexes positions when a media item is removed from the user's library", () => {
        const now = new Date("2026-12-22T00:00:00.000Z");
        mediaOfYearMutations.saveYearPicks(1, 2026, [
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: true, blurb: null },
            { mediaId: 10, mediaType: MediaType.SERIES, isOverall: false, blurb: null },
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: false, blurb: null },
        ], now);

        mediaOfYearMutations.deleteUserMediaPicks(1, MediaType.MOVIES, 1);

        const remaining = mediaOfYearReads.getYearPicks(1, 2026);
        expect(remaining.map((i) => ({ id: i.mediaId, pos: i.position }))).toEqual([
            { id: 10, pos: 0 },
            { id: 2, pos: 1 },
        ]);
    });
});
