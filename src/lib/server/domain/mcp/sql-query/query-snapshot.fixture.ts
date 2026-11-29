import Database from "bun:sqlite";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";


export function createQueryTestSource(): Database {
    const source = new Database(":memory:");
    const db = createDrizzleClient(source);

    migrateDatabase(db, { migrationsFolder: "./drizzle" });
    source.run("PRAGMA foreign_keys = ON");

    return source;
}
