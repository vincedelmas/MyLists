import Database from "bun:sqlite";
import {serverEnv} from "@/server/env";
import {lazy} from "@/server/core/lazy";
import {createDrizzleClient} from "@/server/database/sqlite";
import type {SQLiteBunDatabase} from "drizzle-orm/bun-sqlite";


let sqlite: Database | undefined;


export const getDb = lazy((): SQLiteBunDatabase => {
    sqlite = new Database(serverEnv.DATABASE_URL, { create: true });

    sqlite.run("PRAGMA busy_timeout = 10000");
    sqlite.run("PRAGMA foreign_keys = ON");
    sqlite.run("PRAGMA journal_mode = WAL");
    sqlite.run("PRAGMA synchronous = NORMAL");
    sqlite.run("PRAGMA temp_store = MEMORY");
    sqlite.run("PRAGMA cache_size = -64000");
    sqlite.run("PRAGMA mmap_size = 268435456");

    return createDrizzleClient(sqlite);
});


export const closeDb = () => {
    sqlite?.close();
    sqlite = undefined;
};
