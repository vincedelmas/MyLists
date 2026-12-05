import Database from "bun:sqlite";
import {serverEnv} from "@/env/server";
import {createServerOnlyFn} from "@tanstack/react-start";
import {createDrizzleClient} from "@/lib/server/database/sqlite";


const sqlite = new Database(serverEnv.DATABASE_URL, { create: true });


sqlite.run("PRAGMA busy_timeout = 10000");
sqlite.run("PRAGMA foreign_keys = ON");
sqlite.run("PRAGMA journal_mode = WAL");
sqlite.run("PRAGMA synchronous = NORMAL");
sqlite.run("PRAGMA temp_store = MEMORY");
sqlite.run("PRAGMA cache_size = -64000");
sqlite.run("PRAGMA mmap_size = 268435456");


const getDbConnection = createServerOnlyFn(() => {
    return createDrizzleClient(sqlite);
});


export const db = getDbConnection();
