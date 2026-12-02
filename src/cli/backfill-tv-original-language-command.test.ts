import Database from "bun:sqlite";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {MediaType} from "@/lib/utils/enums";
import {afterEach, beforeEach, describe, expect, it} from "vitest";
import {createDrizzleClient, migrateDatabase} from "@/lib/server/database/sqlite";
import {backfillTvOriginalLanguage} from "@/cli/backfill-tv-original-language-command";


const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../drizzle");


describe("backfillTvOriginalLanguage", () => {
    let sqlite: Database;

    beforeEach(() => {
        sqlite = new Database(":memory:");
        const db = createDrizzleClient(sqlite);
        migrateDatabase(db, { migrationsFolder: MIGRATIONS_FOLDER });
    });

    afterEach(() => {
        sqlite.close();
    });

    const seedRows = () => {
        sqlite.run(`INSERT INTO anime (id, api_id, name, image_cover, duration, total_seasons, total_episodes, origin_country, original_language) VALUES
            (1, 1001, 'JP Anime', '1.jpg', 24, 1, 12, 'JP', NULL),
            (2, 1002, 'Null Country Anime', '2.jpg', 24, 1, 12, NULL, NULL),
            (3, 1003, 'Blank Country Anime', '3.jpg', 24, 1, 12, '  ', '   '),
            (4, 1004, 'CN Donghua', '4.jpg', 24, 1, 12, 'CN', NULL),
            (5, 1005, 'Already Filled Anime', '5.jpg', 24, 1, 12, 'JP', 'en')
        `);
        sqlite.run(`INSERT INTO series (id, api_id, name, image_cover, duration, total_seasons, total_episodes, origin_country, original_language) VALUES
            (1, 2001, 'US Show', '1.jpg', 40, 1, 10, 'US', NULL),
            (2, 2002, 'FR Show', '2.jpg', 40, 1, 10, 'FR', ''),
            (3, 2003, 'Missing On Tmdb', '3.jpg', 40, 1, 10, 'GB', NULL),
            (4, 2004, 'Already Filled Show', '4.jpg', 40, 1, 10, 'KR', 'ko')
        `);
    };

    const createMockFetch = (responses: Record<number, () => Response>) => {
        return async (input: string) => {
            const match = input.match(/\/tv\/(\d+)\?/);
            const apiId = match ? Number(match[1]) : -1;
            const factory = responses[apiId];
            if (!factory) return new Response(null, { status: 404 });
            return factory();
        };
    };

    it("bulk-sets 'ja' for JP/empty anime, fetches non-JP anime and series, and skips 404s", async () => {
        seedRows();
        const calledIds: number[] = [];
        const fetchFn = createMockFetch({
            1004: () => {
                calledIds.push(1004);
                return Response.json({ id: 1004, original_language: "zh" });
            },
            2001: () => {
                calledIds.push(2001);
                return Response.json({ id: 2001, original_language: "en" });
            },
            2002: () => {
                calledIds.push(2002);
                return Response.json({ id: 2002, original_language: "fr" });
            },
            2003: () => {
                calledIds.push(2003);
                return new Response(null, { status: 404 });
            },
        });

        const summary = await backfillTvOriginalLanguage(sqlite, {
            rps: 1000,
            apiKey: "test-key",
            fetchFn,
            log: () => {},
            warn: () => {},
        });

        expect(summary).toEqual({
            dryRun: false,
            interrupted: false,
            animeBulkUpdated: 3,
            queuedForFetch: 4,
            processed: 4,
            updated: 3,
            notFound: 1,
            empty: 0,
            errors: 0,
        });
        expect(calledIds.sort()).toEqual([1004, 2001, 2002, 2003]);

        expect(sqlite.query("SELECT id, original_language FROM anime ORDER BY id").all()).toEqual([
            { id: 1, original_language: "ja" },
            { id: 2, original_language: "ja" },
            { id: 3, original_language: "ja" },
            { id: 4, original_language: "zh" },
            { id: 5, original_language: "en" },
        ]);
        expect(sqlite.query("SELECT id, original_language FROM series ORDER BY id").all()).toEqual([
            { id: 1, original_language: "en" },
            { id: 2, original_language: "fr" },
            { id: 3, original_language: null },
            { id: 4, original_language: "ko" },
        ]);
    });

    it("supports --dry-run without mutating rows or calling TMDB", async () => {
        seedRows();
        let calls = 0;
        const fetchFn = async () => {
            calls += 1;
            return Response.json({ original_language: "en" });
        };

        const summary = await backfillTvOriginalLanguage(sqlite, {
            dryRun: true,
            fetchFn,
            log: () => {},
            warn: () => {},
        });

        expect(summary).toMatchObject({ dryRun: true, animeBulkUpdated: 3, queuedForFetch: 4, updated: 0 });
        expect(calls).toBe(0);
        expect(sqlite.query("SELECT COUNT(*) AS count FROM anime WHERE original_language IS NULL OR trim(original_language) = ''").get()).toEqual({ count: 4 });
    });

    it("fails before mutating the database when THEMOVIEDB_API_KEY is missing and fetches are required", async () => {
        seedRows();

        await expect(backfillTvOriginalLanguage(sqlite, {
            log: () => {},
            warn: () => {},
        })).rejects.toThrow("THEMOVIEDB_API_KEY");

        expect(sqlite.query("SELECT COUNT(*) AS count FROM anime WHERE original_language = 'ja'").get()).toEqual({ count: 0 });
    });

    it("stops cleanly on abort without losing processed accounting", async () => {
        seedRows();
        const controller = new AbortController();
        const fetchFn = createMockFetch({
            1004: () => {
                controller.abort();
                return Response.json({ original_language: "zh" });
            },
            2001: () => Response.json({ original_language: "en" }),
        });

        const summary = await backfillTvOriginalLanguage(sqlite, {
            rps: 1,
            apiKey: "test-key",
            signal: controller.signal,
            fetchFn,
            log: () => {},
            warn: () => {},
        });

        expect(summary.interrupted).toBe(true);
        expect(summary.processed).toBe(summary.updated + summary.notFound + summary.empty + summary.errors);
    });

    it("supports --fetch-all-anime, --limit, and resuming remaining rows", async () => {
        seedRows();
        const fetchFn = createMockFetch({
            1001: () => Response.json({ original_language: "ja" }),
            1002: () => Response.json({ original_language: "ja" }),
            1003: () => Response.json({ original_language: "ja" }),
            1004: () => Response.json({ original_language: "zh" }),
        });

        const firstRun = await backfillTvOriginalLanguage(sqlite, {
            rps: 1000,
            limit: 2,
            apiKey: "test-key",
            fetchAllAnime: true,
            mediaTypes: [MediaType.ANIME],
            fetchFn,
            log: () => {},
            warn: () => {},
        });
        expect(firstRun).toMatchObject({ animeBulkUpdated: 0, queuedForFetch: 2, updated: 2 });

        const secondRun = await backfillTvOriginalLanguage(sqlite, {
            rps: 1000,
            apiKey: "test-key",
            fetchAllAnime: true,
            mediaTypes: [MediaType.ANIME],
            fetchFn,
            log: () => {},
            warn: () => {},
        });
        expect(secondRun).toMatchObject({ animeBulkUpdated: 0, queuedForFetch: 2, updated: 2 });
        expect(sqlite.query("SELECT COUNT(*) AS count FROM anime WHERE original_language IS NULL").get()).toEqual({ count: 0 });
    });

    it("retries on HTTP 429 and aborts fatally on HTTP 401", async () => {
        sqlite.run("INSERT INTO series (id, api_id, name, image_cover, duration, total_seasons, total_episodes) VALUES (1, 3001, 'Retry Show', '1.jpg', 40, 1, 10)");

        let attempts = 0;
        const retryFetch = async () => {
            attempts += 1;
            if (attempts === 1) {
                return new Response(null, { status: 429, headers: { "Retry-After": "0" } });
            }
            return Response.json({ original_language: "ko" });
        };

        const retrySummary = await backfillTvOriginalLanguage(sqlite, {
            rps: 1000,
            apiKey: "test-key",
            mediaTypes: [MediaType.SERIES],
            fetchFn: retryFetch,
            log: () => {},
            warn: () => {},
        });

        expect(attempts).toBe(2);
        expect(retrySummary.updated).toBe(1);
        expect(sqlite.query("SELECT original_language FROM series WHERE id = 1").get()).toEqual({ original_language: "ko" });

        sqlite.run("INSERT INTO series (id, api_id, name, image_cover, duration, total_seasons, total_episodes) VALUES (2, 3002, 'Auth Fail Show', '2.jpg', 40, 1, 10)");
        await expect(backfillTvOriginalLanguage(sqlite, {
            rps: 1000,
            apiKey: "bad-key",
            mediaTypes: [MediaType.SERIES],
            fetchFn: async () => new Response(null, { status: 401 }),
            log: () => {},
            warn: () => {},
        })).rejects.toThrow("HTTP 401");
    });

    it("migrates saved dynamic-list series langs to countries and strips anime langs in the SQL migration", () => {
        sqlite.run("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (1, 'Tester', 'tester@example.invalid', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)");
        const legacySpec = {
            version: 2,
            display: "grid",
            title: "US & JP TV",
            sort: { field: "title", direction: "asc" },
            mediaTypes: "all",
            filters: {
                mediaFilters: {
                    series: { langs: ["US", "GB"], networks: ["HBO"] },
                    anime: { langs: ["JP"], networks: ["TV Tokyo"] },
                    movies: { langs: ["fr"] },
                },
            },
        };
        sqlite.run("INSERT INTO smart_views (id, user_id, spec) VALUES (1, 1, ?)", [JSON.stringify(legacySpec)]);

        const migrationSql = readFileSync(resolve(MIGRATIONS_FOLDER, "20261202144306_tv_original_language/migration.sql"), "utf8");
        const updateStatements = migrationSql.split("--> statement-breakpoint").filter(stmt => stmt.trim().startsWith("UPDATE"));
        for (const stmt of updateStatements) {
            sqlite.run(stmt);
        }

        const migrated = sqlite.query<{ spec: string }, []>("SELECT spec FROM smart_views WHERE id = 1").get()!;
        expect(JSON.parse(migrated.spec)).toEqual({
            ...legacySpec,
            filters: {
                mediaFilters: {
                    series: { countries: ["US", "GB"], networks: ["HBO"] },
                    anime: { networks: ["TV Tokyo"] },
                    movies: { langs: ["fr"] },
                },
            },
        });
    });
});
