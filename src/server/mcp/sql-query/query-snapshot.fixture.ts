import {tmpdir} from "node:os";
import {join} from "node:path";
import Database from "bun:sqlite";
import {mkdtempSync, rmSync} from "node:fs";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";


export function createQueryTestSource(): Database {
    const dir = mkdtempSync(join(tmpdir(), "mylists-query-source-"));
    const source = new Database(join(dir, "source.db"));
    const db = createDrizzleClient(source);

    migrateDatabase(db, { migrationsFolder: "./drizzle" });
    source.run("PRAGMA foreign_keys = ON");

    let cleaned = false;
    const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        rmSync(dir, { recursive: true, force: true });
    };

    const originalClose = source.close.bind(source);
    source.close = ((throwOnError?: boolean) => {
        try {
            return originalClose(throwOnError);
        }
        finally {
            cleanup();
        }
    }) as Database["close"];

    const originalDispose = source[Symbol.dispose]?.bind(source);
    source[Symbol.dispose] = () => {
        try {
            if (originalDispose) originalDispose();
            else originalClose();
        }
        finally {
            cleanup();
        }
    };

    return source;
}
