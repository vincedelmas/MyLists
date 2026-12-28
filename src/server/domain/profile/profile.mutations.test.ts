import Database from "bun:sqlite";
import {MediaType} from "@/shared/utils/enums";
import type {CacheManager} from "@/server/core/cache/cache-manager";
import * as schema from "@/server/database/schema";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {createDefaultHighlightedMediaSettings} from "@/shared/types/profile-custom.types";
import * as profileReads from "./profile.reads";
import * as profileMutations from "./profile.mutations";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));


vi.mock("@/server/database/db", () => ({
    get db() { return dbContext.db; },
}));


const createTestCache = (): CacheManager => {
    const store = new Map<string, { value: unknown; expires: number }>();
    const pending = new Map<string, Promise<unknown>>();
    const get = async <T>(key: string) => {
        const entry = store.get(key);
        if (entry && entry.expires > Date.now()) return entry.value as T;
        store.delete(key);
        return undefined;
    };
    const set = async (key: string, value: unknown, ttl = 5 * 60 * 1000) => {
        store.set(key, { value, expires: Date.now() + ttl });
    };
    const del = async (key: string) => { store.delete(key); };
    const wrap = async <T>(key: string, fn: () => T | Promise<T>, options?: { ttl?: number }) => {
        const existing = pending.get(key);
        if (existing) return existing as Promise<T>;
        const promise = (async () => {
            const cached = await get<T>(key);
            if (cached !== undefined) return cached;
            const result = await fn();
            await set(key, result, options?.ttl);
            return result;
        })();
        pending.set(key, promise);
        try { return await promise; } finally { pending.delete(key); }
    };
    return { get, set, del, wrap };
};


describe("profile customization", () => {
    let sqlite: Database;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        dbContext.db = createDrizzleClient(sqlite);
        migrateDatabase(dbContext.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        dbContext.db.insert(schema.user).values([1, 2].map(id => ({
            id, name: `profile-${id}`, email: `profile-${id}@example.com`, emailVerified: true,
            createdAt: "2025-01-01 00:00:00", updatedAt: "2025-01-01 00:00:00",
        }))).run();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.clearAllTimers();
        vi.useRealTimers();
        sqlite.close();
    });

    it("deduplicates profile views per viewer and target until the five-minute window expires", async () => {
        vi.useFakeTimers();
        const cache = createTestCache();
        await Promise.all(Array.from({ length: 5 }, () => profileMutations.incrementProfileView(3, 1, cache)));
        await profileMutations.incrementProfileView(3, 1, cache);
        expect(dbContext.db.select().from(schema.user).all().map(user => user.profileViews)).toEqual([1, 0]);

        await profileMutations.incrementProfileView(4, 1, cache);
        await profileMutations.incrementProfileView(3, 2, cache);
        expect(dbContext.db.select().from(schema.user).all().map(user => user.profileViews)).toEqual([2, 1]);

        vi.advanceTimersByTime(5 * 60 * 1000);
        await profileMutations.incrementProfileView(3, 1, cache);
        expect(dbContext.db.select().from(schema.user).all().map(user => user.profileViews)).toEqual([3, 1]);
    });

    it("counts media-list views independently by media type, viewer, target, and profile", async () => {
        vi.useFakeTimers();
        const cache = createTestCache();
        dbContext.db.insert(schema.userMediaSettings).values([
            { userId: 1, mediaType: MediaType.BOOKS, active: true },
            { userId: 1, mediaType: MediaType.MOVIES, active: true },
            { userId: 2, mediaType: MediaType.BOOKS, active: true },
        ]).run();

        await profileMutations.incrementProfileView(3, 1, cache);
        await Promise.all(Array.from({ length: 5 }, () => profileMutations.incrementMediaTypeView(3, 1, MediaType.BOOKS, cache)));
        await profileMutations.incrementMediaTypeView(3, 1, MediaType.BOOKS, cache);
        expect(dbContext.db.select().from(schema.userMediaSettings).all().map(settings => settings.views)).toEqual([1, 0, 0]);

        await profileMutations.incrementMediaTypeView(4, 1, MediaType.BOOKS, cache);
        await profileMutations.incrementMediaTypeView(3, 1, MediaType.MOVIES, cache);
        await profileMutations.incrementMediaTypeView(3, 2, MediaType.BOOKS, cache);
        expect(dbContext.db.select().from(schema.userMediaSettings).all().map(settings => settings.views)).toEqual([2, 1, 1]);

        vi.advanceTimersByTime(5 * 60 * 1000);
        await profileMutations.incrementMediaTypeView(3, 1, MediaType.BOOKS, cache);
        expect(dbContext.db.select().from(schema.userMediaSettings).all().map(settings => settings.views)).toEqual([3, 1, 1]);
    });

    it("does not suppress retries after a failed view update", async () => {
        vi.useFakeTimers();
        const cache = createTestCache();
        sqlite.run("CREATE TRIGGER fail_view_once BEFORE UPDATE ON user BEGIN SELECT RAISE(ABORT, 'write failed'); END");

        await expect(profileMutations.incrementProfileView(3, 1, cache)).rejects.toThrow();
        sqlite.run("DROP TRIGGER fail_view_once");
        await profileMutations.incrementProfileView(3, 1, cache);
        expect(dbContext.db.select().from(schema.user).all().map(user => user.profileViews)).toEqual([1, 0]);
    });

    it("defaults existing profiles to visible and saves the owner's choice alongside highlights", () => {
        const highlights = createDefaultHighlightedMediaSettings();
        highlights.overview.title = "My favorites";
        dbContext.db.insert(schema.profileCustom).values({ userId: 1, key: "highlightedMedia", value: highlights }).run();
        expect(profileReads.getContinueVisibility(1)).toBe(true);
        expect(profileReads.getMediaOfYearVisibility(1)).toBe(true);

        profileMutations.saveProfileCustomSettings(1, { ...highlights, showContinue: false, showMediaOfYear: false });
        expect(profileReads.getContinueVisibility(1)).toBe(false);
        expect(profileReads.getMediaOfYearVisibility(1)).toBe(false);
        expect(profileReads.getContinueVisibility(2)).toBe(true);
        expect(profileReads.getMediaOfYearVisibility(2)).toBe(true);
        expect(profileReads.getHighlightedMediaSettings(1)).toEqual(highlights);

        profileMutations.saveProfileCustomSettings(1, { ...highlights, showContinue: true, showMediaOfYear: true });
        expect(profileReads.getContinueVisibility(1)).toBe(true);
        expect(profileReads.getMediaOfYearVisibility(1)).toBe(true);
        expect(profileReads.getHighlightedMediaSettings(1)).toEqual(highlights);
    });

    it("preserves previous customization if either setting cannot be saved", () => {
        const highlights = createDefaultHighlightedMediaSettings();
        dbContext.db.insert(schema.profileCustom).values({ userId: 1, key: "highlightedMedia", value: highlights }).run();
        sqlite.run(`CREATE TRIGGER fail_visibility BEFORE INSERT ON profile_custom
            WHEN NEW.key = 'showContinue'
            BEGIN SELECT RAISE(ABORT, 'visibility failure'); END`);

        expect(() => profileMutations.saveProfileCustomSettings(1, {
            ...highlights,
            overview: { ...highlights.overview, title: "Unsaved title" },
            showContinue: false,
            showMediaOfYear: false,
        })).toThrow();
        expect(profileReads.getHighlightedMediaSettings(1)).toEqual(highlights);
        expect(profileReads.getContinueVisibility(1)).toBe(true);
        expect(profileReads.getMediaOfYearVisibility(1)).toBe(true);
    });
});
