import Database from "bun:sqlite";
import {MediaType, Status} from "@/lib/utils/enums";
import * as schema from "@/lib/server/database/schema";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {ProfileRepository} from "@/lib/server/domain/profile/profile.repository";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {YearRecapService} from "@/lib/server/domain/year-recap/year-recap.service";
import {MediaOfYearService} from "@/lib/server/domain/media-of-year/media-of-year.service";
import {MediaOfYearRepository} from "@/lib/server/domain/media-of-year/media-of-year.repository";
import type {MediaMonthlyActivityRegistry, MediaServiceRegistry} from "@/lib/server/domain/media/media.registries";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));

vi.mock("@/lib/server/database/db", () => ({
    get db() { return dbContext.db; },
}));
vi.mock("@/env/client", () => ({ clientEnv: { VITE_BASE_URL: "http://localhost:3000" } }));
vi.mock("@/env/server", () => ({ serverEnv: { UPLOADS_DIR_NAME: "static" } }));


describe("MediaOfYearService", () => {
    let sqlite: Database;
    let service: MediaOfYearService;
    let releaseAvailable: boolean;
    let ownedMedia: Set<string>;
    let mediaCatalog: Map<string, { id: number; name: string; imageCover: string; rating: number | null; duration: number | null; favorite: boolean | null; releaseDate: string | null }>;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        dbContext.db = createDrizzleClient(sqlite);
        migrateDatabase(dbContext.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");

        dbContext.db.insert(schema.user).values({
            id: 1,
            name: "alice",
            email: "alice@example.com",
            emailVerified: true,
            createdAt: "2025-01-01 00:00:00",
            updatedAt: "2025-01-01 00:00:00",
        }).run();

        dbContext.db.insert(schema.userMediaSettings).values([
            { userId: 1, mediaType: MediaType.MOVIES, active: true },
            { userId: 1, mediaType: MediaType.SERIES, active: true },
            { userId: 1, mediaType: MediaType.GAMES, active: false },
        ]).run();

        releaseAvailable = true;
        ownedMedia = new Set(["movies:1", "movies:2", "series:10", "games:99"]);
        mediaCatalog = new Map([
            ["movies:1", { id: 1, name: "Conclave", imageCover: "/conclave.webp", rating: 9.5, duration: 120, favorite: true, releaseDate: "2024-10-25" }],
            ["movies:2", { id: 2, name: "Edge of Tomorrow", imageCover: "/edge.webp", rating: 9.0, duration: 113, favorite: false, releaseDate: "2014-05-27" }],
            ["series:10", { id: 10, name: "11.22.63", imageCover: "/112263.jpg", rating: 9.0, duration: 50, favorite: true, releaseDate: "2016-02-15" }],
            ["games:99", { id: 99, name: "Sephiria", imageCover: "/sephiria.webp", rating: 8.5, duration: null, favorite: false, releaseDate: "2026-03-01" }],
        ]);

        const mockMonthlyRegistry = {
            get: (mediaType: MediaType) => ({
                progressToMinutes: (progress: number) => progress,
                getMediaByIds: async (ids: number[]) =>
                    ids.flatMap((id) => {
                        const found = mediaCatalog.get(`${mediaType}:${id}`);
                        return found ? [found] : [];
                    }),
            }),
        } as unknown as MediaMonthlyActivityRegistry;

        const mockMediaServiceRegistry = {
            get: (mediaType: MediaType) => ({
                findUserMedia: (_userId: number, mediaId: number) =>
                    ownedMedia.has(`${mediaType}:${mediaId}`) ? { status: Status.COMPLETED } : null,
            }),
        } as unknown as MediaServiceRegistry;

        const mockYearRecapService = {
            getReleaseStatus: async (year: number) => ({
                year,
                mode: "automatic" as const,
                isAvailable: releaseAvailable,
                automaticReleaseAt: `${year}-12-20T00:00:00.000Z`,
            }),
        } as unknown as YearRecapService;

        service = new MediaOfYearService(
            MediaOfYearRepository,
            ProfileRepository,
            mockMonthlyRegistry,
            mockMediaServiceRegistry,
            mockYearRecapService,
        );
    });

    afterEach(() => {
        sqlite.close();
    });

    it("gates the current year on Year Recap release status while allowing past-year backfill", async () => {
        releaseAvailable = false;
        const now = new Date("2026-06-15T00:00:00.000Z");

        await expect(service.saveYearPicks(1, 2026, [
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: true, blurb: null },
        ], now)).rejects.toThrow("unlocks alongside");

        const backfilled = await service.saveYearPicks(1, 2025, [
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: true, blurb: "Great rewatch" },
        ], now);

        expect(backfilled).toEqual({ year: 2025, count: 1 });
        expect(await service.getYearPicks(1, 2025)).toHaveLength(1);
    });

    it("floats the crowned Overall winner to slot #1 and preserves order of remaining picks", async () => {
        const now = new Date("2026-12-22T00:00:00.000Z");
        await service.saveYearPicks(1, 2026, [
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: false, blurb: "First non-overall" },
            { mediaId: 10, mediaType: MediaType.SERIES, isOverall: true, blurb: "Crowned pick" },
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: false, blurb: "" },
        ], now);

        const saved = await service.getYearPicks(1, 2026);
        expect(saved.map((item) => ({ id: item.mediaId, pos: item.position, overall: item.isOverall, blurb: item.blurb }))).toEqual([
            { id: 10, pos: 0, overall: true, blurb: "Crowned pick" },
            { id: 2, pos: 1, overall: false, blurb: "First non-overall" },
            { id: 1, pos: 2, overall: false, blurb: null },
        ]);
    });

    it("blocks new picks from inactive media types but preserves previously saved picks if a type is later deactivated", async () => {
        const now = new Date("2026-12-22T00:00:00.000Z");

        await expect(service.saveYearPicks(1, 2026, [
            { mediaId: 99, mediaType: MediaType.GAMES, isOverall: false, blurb: null },
        ], now)).rejects.toThrow("active media types");

        // Pre-existing saved pick from before Games was deactivated
        MediaOfYearRepository.replaceYearPicks(1, 2025, [
            { mediaId: 99, mediaType: MediaType.GAMES, position: 0, isOverall: true, blurb: "Old pick" },
        ]);

        await service.saveYearPicks(1, 2025, [
            { mediaId: 99, mediaType: MediaType.GAMES, isOverall: true, blurb: "Still allowed to edit" },
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: false, blurb: null },
        ], now);

        const updated = await service.getYearPicks(1, 2025);
        expect(updated.map((i) => i.mediaId)).toEqual([99, 1]);
    });

    it("clears picks and re-indexes positions when a media item is removed from the user's library", async () => {
        const now = new Date("2026-12-22T00:00:00.000Z");
        await service.saveYearPicks(1, 2026, [
            { mediaId: 1, mediaType: MediaType.MOVIES, isOverall: true, blurb: null },
            { mediaId: 10, mediaType: MediaType.SERIES, isOverall: false, blurb: null },
            { mediaId: 2, mediaType: MediaType.MOVIES, isOverall: false, blurb: null },
        ], now);

        MediaOfYearRepository.deleteUserMediaPicks(1, MediaType.MOVIES, 1);

        const remaining = await service.getYearPicks(1, 2026);
        expect(remaining.map((i) => ({ id: i.mediaId, pos: i.position }))).toEqual([
            { id: 10, pos: 0 },
            { id: 2, pos: 1 },
        ]);
    });
});
