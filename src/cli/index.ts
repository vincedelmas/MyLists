import Database from "bun:sqlite";
import {resolve} from "node:path";


if (process.argv.length === 3 && process.argv[2] === "migrate") {
    // Keep startup migrations independent of Redis, app container, and drizzle-kit
    try {
        const databaseUrl = process.env.DATABASE_URL;
        if (!databaseUrl) {
            throw new Error("DATABASE_URL must be set to the same db used by the web app.");
        }

        const { runMigrateCommand } = await import("./migrate-command");
        runMigrateCommand(databaseUrl, resolve(import.meta.dirname, "../../drizzle"));
        console.log("Database migrations applied.");
        process.exit(0);
    }
    catch (error) {
        console.error("Failed to run database migrations:", error instanceof Error ? error.message : error);
        process.exit(1);
    }
}


if (process.argv.length === 3 && process.argv[2] === "import-drain") {
    // Keep import system independent of Redis, app container, and drizzle-kit
    try {
        const databaseUrl = process.env.DATABASE_URL;
        if (!databaseUrl) {
            throw new Error("DATABASE_URL must be set to the same database used by the web app.");
        }

        const db = new Database(databaseUrl, { readonly: true });
        let pending;

        try {
            db.run("PRAGMA busy_timeout = 10000");
            pending = db
                .query("SELECT 1 FROM import_jobs WHERE status = 'processing' OR (status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= datetime('now'))) LIMIT 1")
                .get();
        }
        finally {
            db.close();
        }

        if (!pending) {
            process.exit(0);
        }
    }
    catch (error) {
        console.error("Could not check the import queue:", error);
        process.exit(1);
    }

    try {
        const { runImportDrainCommand } = await import("./import-drain-command");
        await runImportDrainCommand(process.env.DATABASE_URL!);
        process.exit(0);
    }
    catch (error) {
        console.error("Failed to drain imports:", error);
        process.exit(1);
    }
}


await import("./commands");
