import {tmpdir} from "node:os";
import Database from "bun:sqlite";
import {join, resolve} from "node:path";
import {ImportJobStatus} from "@/shared/utils/enums";
import {createDrizzleClient, migrateDatabase} from "@/server/database/sqlite";
import {existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync} from "node:fs";
import {afterEach, beforeEach, describe, expect, it} from "bun:test";


describe("CLI entry point", () => {
    let directory: string;
    let databasePath: string;
    let sqlite: Database;

    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "mylists-import-cli-"));
        mkdirSync(join(directory, "instance"));
        databasePath = join(directory, "instance/site.db");
        sqlite = new Database(databasePath);
        const db = createDrizzleClient(sqlite);
        migrateDatabase(db, { migrationsFolder: resolve(import.meta.dirname, "../../../drizzle") });
        sqlite.run("PRAGMA journal_mode = WAL");
        sqlite.run("PRAGMA foreign_keys = ON");
        sqlite.run("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (1, 'Import test', 'import@example.invalid', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
    });

    afterEach(() => {
        sqlite.close();
        rmSync(directory, { recursive: true, force: true });
    });

    const startCli = (args = ["import-drain"], fullEnvironment = false, overrides: Record<string, string | undefined> = {}, bunArgs: string[] = []) => {
        return Bun.spawn([process.execPath, "--no-env-file", ...bunArgs, resolve(import.meta.dirname, "index.ts"), ...args], {
            cwd: directory,
            env: {
                NODE_ENV: "test",
                REDIS_ENABLED: "false",
                PATH: process.env.PATH,
                DATABASE_URL: databasePath,
                BASE_UPLOADS_LOCATION: join(directory, "uploads"),
                ...(fullEnvironment ? {
                    ADMIN_PASSWORD: "ImportCliTest123!",
                    ADMIN_TOKEN_SECRET: "import-cli-test-admin-token-secret",
                    BETTER_AUTH_SECRET: "import-cli-test-auth-secret-12345678",
                } : {}),
                ...overrides,
            },
            stdout: "pipe",
            stderr: "pipe",
        });
    };

    const runCli = async (args = ["import-drain"], fullEnvironment = false, overrides: Record<string, string | undefined> = {}) => {
        const child = startCli(args, fullEnvironment, overrides);
        const [exitCode, stdout, stderr] = await Promise.all([
            child.exited,
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
        ]);
        return { exitCode, stdout, stderr };
    };

    it("creates and migrates a database via migrate and stays idempotent", async () => {
        const freshDatabase = join(directory, "fresh.db");
        const first = await runCli(["migrate"], false, { DATABASE_URL: freshDatabase });
        expect(first, first.stderr).toMatchObject({ exitCode: 0 });
        expect(existsSync(freshDatabase)).toBe(true);

        const fresh = new Database(freshDatabase, { readonly: true });
        try {
            const count = fresh.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM __drizzle_migrations").get()!.count;
            expect(count).toBeGreaterThan(0);

            const second = await runCli(["migrate"], false, { DATABASE_URL: freshDatabase });
            expect(second, second.stderr).toMatchObject({ exitCode: 0 });
            expect(fresh.query<{ count: number }, []>("SELECT COUNT(*) AS count FROM __drizzle_migrations").get()!.count).toBe(count);
        }
        finally {
            fresh.close();
        }
    });

    it("reports a missing database without creating it", async () => {
        const missingDatabase = join(directory, "missing.db");
        const result = await runCli(["import-drain"], false, { DATABASE_URL: missingDatabase });
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain("Could not check the import queue");
        expect(existsSync(missingDatabase)).toBe(false);
    });

    it.each([ImportJobStatus.QUEUED, ImportJobStatus.PROCESSING, "due-retry"])("loads the real drain for a %s job, including recovery without queued jobs", async state => {
        const status = state === "due-retry" ? ImportJobStatus.QUEUED : state;
        sqlite.run("INSERT INTO movies (id, api_id, name, image_cover, duration, release_date) VALUES (100, 100, 'Import test movie', 'test.jpg', 100, '2024-01-01')");
        sqlite.run("INSERT INTO import_jobs (id, user_id, source, status, total_count) VALUES (1, 1, 'mylists', ?, 1)", [status]);
        if (state === "due-retry") sqlite.run("UPDATE import_jobs SET next_attempt_at = datetime('now', '-1 minute'), error = 'Provider paused' WHERE id = 1");
        sqlite.run(`INSERT INTO import_items (job_id, row_number, name, media_type, external_api_id, external_api_source, status, payload_json)
            VALUES (1, 2, 'Import test movie', 'movies', '100', 'tmdb', ?, ?)`,
            [status, JSON.stringify({ status: "Completed", redo: 0, total: 1, rating: 8, favorite: true, comment: "CLI test" })]);

        const result = await runCli(["import-drain"], true);
        expect(result, result.stderr).toMatchObject({ exitCode: 0 });
        expect(sqlite.query("SELECT status, completed_count FROM import_jobs WHERE id = 1").get())
            .toEqual({ status: ImportJobStatus.COMPLETED, completed_count: 1 });
        expect(sqlite.query("SELECT user_id, media_id, rating, comment FROM movies_list").all())
            .toEqual([{ user_id: 1, media_id: 100, rating: 8, comment: "CLI test" }]);
    });

    it("fails without flock instead of recovering jobs without exclusive ownership", async () => {
        sqlite.run("INSERT INTO import_jobs (user_id, source, status) VALUES (1, 'mylists', 'processing')");
        const result = await runCli(["import-drain"], false, { PATH: directory });
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain("Could not run flock");
        expect(sqlite.query("SELECT status FROM import_jobs").get()).toEqual({ status: "processing" });
    });

    it("keeps a live owner exclusive and recovers immediately after SIGKILL without duplicating its insert", async () => {
        sqlite.run("INSERT INTO movies (id, api_id, name, image_cover, duration) VALUES (100, 100, 'Crash test movie', 'test.jpg', 100)");
        sqlite.run("INSERT INTO import_jobs (id, user_id, source, status, total_count) VALUES (1, 1, 'mylists', 'queued', 1)");
        sqlite.run(`INSERT INTO import_items (job_id, row_number, name, media_type, external_api_id, external_api_source, status, payload_json)
            VALUES (1, 2, 'Crash test movie', 'movies', '100', 'tmdb', 'queued', ?)`,
            [JSON.stringify({ status: "Completed", redo: 0, total: 1, rating: 8, favorite: true, comment: "Preserve after crash" })]);

        const preload = join(directory, "pause-after-insert.ts");
        const mutationsPath = resolve(import.meta.dirname, "../domain/imports/import.mutations.ts");
        writeFileSync(preload, `
            import {readFileSync, writeSync} from "node:fs";
            const targetPath = ${JSON.stringify(mutationsPath)};
            (globalThis as Record<string, unknown>).__pauseAfterInsert = () => {
                writeSync(1, "PAUSED_AFTER_INSERT\\n");
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
            };
            Bun.plugin({
                name: "pause-after-insert",
                setup(build) {
                    build.onLoad({ filter: /import\\.mutations\\.ts$/ }, (args) => {
                        if (args.path !== targetPath) return;
                        const source = readFileSync(args.path, "utf8");
                        const contents = source.replace(
                            "export const applyItemOutcomes = (",
                            "export const applyItemOutcomes = () => { (globalThis as Record<string, () => void>).__pauseAfterInsert(); return []; }; const _origApplyItemOutcomes = (",
                        );
                        return { contents, loader: "ts" };
                    });
                },
            });
        `);
        const owner = startCli(["import-drain"], true, {}, ["--preload", preload]);
        const timeout = setTimeout(() => owner.kill("SIGKILL"), 10_000);
        let paused = false;

        try {
            for await (const chunk of owner.stdout) {
                if (new TextDecoder().decode(chunk).includes("PAUSED_AFTER_INSERT")) {
                    paused = true;
                    break;
                }
            }
            expect(paused).toBe(true);
            const before = sqlite.query("SELECT status, processed_count FROM import_jobs WHERE id = 1").get();
            expect(before).toEqual({ status: "processing", processed_count: 0 });
            const alias = join(directory, "alias.db");
            symlinkSync(databasePath, alias);
            expect(await runCli(["import-drain"], false, { DATABASE_URL: alias }))
                .toEqual({ exitCode: 0, stdout: "", stderr: "" });
            expect(sqlite.query("SELECT status, processed_count FROM import_jobs WHERE id = 1").get()).toEqual(before);

            owner.kill("SIGKILL");
            await owner.exited;
            const recovered = await runCli(["import-drain"], true);
            expect(recovered, recovered.stderr).toMatchObject({ exitCode: 0 });
            expect(sqlite.query("SELECT status, processed_count, completed_count, existing_count FROM import_jobs WHERE id = 1").get())
                .toEqual({ status: "completed", processed_count: 1, completed_count: 0, existing_count: 1 });
            expect(sqlite.query("SELECT rating, comment FROM movies_list").all())
                .toEqual([{ rating: 8, comment: "Preserve after crash" }]);
        }
        finally {
            clearTimeout(timeout);
            if (owner.exitCode === null) owner.kill("SIGKILL");
            await owner.exited;
        }
    }, 15_000);

});
