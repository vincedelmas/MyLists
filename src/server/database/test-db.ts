import Database from "bun:sqlite";
import {afterEach, beforeEach, expect} from "bun:test";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";


let migratedTemplate: Uint8Array | undefined;
let activeDb: SQLiteBunDatabase | undefined;


export const getMigratedTemplateBytes = () => {
    if (!migratedTemplate) {
        const template = new Database(":memory:");
        migrateDatabase(createDrizzleClient(template), { migrationsFolder: "./drizzle" });
        migratedTemplate = template.serialize();
        template.close();
    }
    return migratedTemplate;
};


export interface TestDb {
    sqlite: Database;
    db: SQLiteBunDatabase;
    close: () => void;
}


export const createTestDb = (): TestDb => {
    const sqlite = Database.deserialize(getMigratedTemplateBytes());
    sqlite.run("PRAGMA foreign_keys = ON");
    const db = createDrizzleClient(sqlite);
    return { sqlite, db, close: () => sqlite.close() };
};


export const getActiveTestDb = (): SQLiteBunDatabase => {
    if (!activeDb) {
        throw new Error("Test database not initialized. Call setupTestDb() or setActiveTestDb() first.");
    }
    return activeDb;
};


export const setActiveTestDb = (db: SQLiteBunDatabase | undefined) => {
    activeDb = db;
};


export const sqliteError = (message: string) =>
    expect.objectContaining({ cause: expect.objectContaining({ message: expect.stringContaining(message) }) });


export const setupTestDb = () => {
    let current: TestDb | undefined;

    beforeEach(() => {
        current = createTestDb();
        activeDb = current.db;
    });

    afterEach(() => {
        current?.close();
        current = undefined;
        activeDb = undefined;
    });

    return {
        get sqlite() {
            if (!current) throw new Error("Test database not initialized.");
            return current.sqlite;
        },
        get db() {
            if (!current) throw new Error("Test database not initialized.");
            return current.db;
        },
    };
};
