import Database from "bun:sqlite";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";


export const runMigrateCommand = (dbPath: string, migrationsFolder = "./drizzle") => {
    const sqlite = new Database(dbPath, { create: true });

    try {
        sqlite.run("PRAGMA busy_timeout = 10000");
        migrateDatabase(createDrizzleClient(sqlite), { migrationsFolder });
    }
    finally {
        sqlite.close();
    }
};
