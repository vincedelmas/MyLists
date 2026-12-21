import Database from "bun:sqlite";
import {existsSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";


export const runMigrateCommand = (dbPath: string) => {
    const adjacent = resolve(dirname(process.execPath), "drizzle");

    const migrationsFolder = import.meta.url.startsWith("file:///$bunfs/")
        ? (existsSync(adjacent) ? adjacent : resolve(process.cwd(), "drizzle"))
        : resolve(import.meta.dirname, "../../drizzle");

    const sqlite = new Database(dbPath, { create: true });

    try {
        sqlite.run("PRAGMA busy_timeout = 10000");
        migrateDatabase(createDrizzleClient(sqlite), { migrationsFolder });
    }
    finally {
        sqlite.close();
    }
};
