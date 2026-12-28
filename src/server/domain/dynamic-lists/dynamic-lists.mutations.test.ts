import Database from "bun:sqlite";
import {eq} from "drizzle-orm";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import * as schema from "@/server/database/schema";
import * as dynamicListReads from "./dynamic-lists.reads";
import * as dynamicListMutations from "./dynamic-lists.mutations";


const dbContext = vi.hoisted(() => ({ db: undefined as unknown as SQLiteBunDatabase }));
vi.mock("@/server/database/db", () => ({ get db() { return dbContext.db; } }));
vi.mock("@/server/env", () => ({ serverEnv: { VITE_BASE_URL: "https://mylists.example.invalid", UPLOADS_DIR_NAME: "static" } }));

const spec: DynamicListSpec = {
    version: 2, title: "Profile view", mediaTypes: "all", filters: {},
    sort: { field: "addedAt", direction: "asc" }, display: "grid",
};


describe("dynamic list persistence", () => {
    let sqlite: Database;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        dbContext.db = createDrizzleClient(sqlite);
        migrateDatabase(dbContext.db, { migrationsFolder: "./drizzle" });
        sqlite.run("PRAGMA foreign_keys = ON");
        dbContext.db.insert(schema.user).values([1, 2].map(id => ({
            id, name: `user${id}`, email: `user${id}@example.invalid`, emailVerified: true,
            createdAt: "2026-01-01", updatedAt: "2026-01-01",
        }))).run();
    });

    afterEach(() => sqlite.close());

    it("creates, updates and deletes only the owner's views, newest first", () => {
        const first = dynamicListMutations.create(1, spec);
        const second = dynamicListMutations.create(1, { ...spec, title: "Second" });
        const other = dynamicListMutations.create(2, { ...spec, title: "Private view" });
        expect(dynamicListReads.getAll(1).map(view => view.id)).toEqual([second.id, first.id]);
        expect(dynamicListReads.getAll(2).map(view => view.id)).toEqual([other.id]);
        expect(() => dynamicListReads.get(2, first.id)).toThrow("Dynamic list not found");
        expect(() => dynamicListMutations.update(2, first.id, { ...spec, title: "Stolen" })).toThrow("Dynamic list not found");
        expect(() => dynamicListMutations.remove(2, first.id)).toThrow("Dynamic list not found");
        expect(dynamicListReads.get(1, first.id).spec.title).toBe(spec.title);
        dynamicListMutations.update(1, first.id, { ...spec, title: "Updated" });
        expect(dynamicListReads.get(1, first.id).spec.title).toBe("Updated");
        dynamicListMutations.remove(1, first.id);
        expect(() => dynamicListReads.get(1, first.id)).toThrow("Dynamic list not found");
        dbContext.db.delete(schema.user).where(eq(schema.user.id, 1)).run();
        expect(dynamicListReads.getAll(1)).toEqual([]);
        expect(dynamicListReads.getAll(2)).toHaveLength(1);
    });

    it("resolves owners independently of whether a dynamic list is pinned", () => {
        const view = dynamicListMutations.create(1, spec);
        expect(dynamicListReads.getOwner(view.id)).toMatchObject({ id: 1, username: "user1" });
        expect(dynamicListReads.getOwner(view.id)).not.toHaveProperty("profilePosition");
        expect(dynamicListReads.get(1, view.id).profilePosition).toBeNull();
        expect(dynamicListReads.getPinned(1)).toEqual([]);
        dbContext.db.update(schema.dynamicLists).set({ profilePosition: 1 }).where(eq(schema.dynamicLists.id, view.id)).run();
        expect(dynamicListReads.getPinned(1)).toMatchObject([{ id: view.id, spec }]);
        expect(dynamicListReads.getPinned(2)).toEqual([]);
    });
});
