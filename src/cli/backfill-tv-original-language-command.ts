import Database from "bun:sqlite";
import {realpathSync} from "node:fs";
import {Command, Option} from "commander";
import {MediaType, type TvMediaType} from "@/lib/utils/enums";


const DEFAULT_RPS = 5;
const MAX_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 15_000;
const PROGRESS_INTERVAL_ROWS = 100;
const PROGRESS_INTERVAL_MS = 10_000;
const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const MISSING_LANGUAGE_CONDITION = "(original_language IS NULL OR trim(original_language) = '')";
const ANIME_JP_CONDITION = "(origin_country IS NULL OR trim(origin_country) = '' OR upper(trim(origin_country)) = 'JP')";


type BackfillTargetRow = {
    id: number;
    apiId: number;
    mediaType: TvMediaType;
};


type FetchRowOutcome =
    | { kind: "updated"; language: string }
    | { kind: "notFound" | "empty" | "error" };


export type BackfillTvOriginalLanguageOptions = {
    rps?: number;
    limit?: number;
    apiKey?: string;
    dryRun?: boolean;
    signal?: AbortSignal;
    fetchAllAnime?: boolean;
    mediaTypes?: TvMediaType[];
    log?: (message: string) => void;
    warn?: (message: string) => void;
    fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
};


export type BackfillTvOriginalLanguageSummary = {
    empty: number;
    errors: number;
    dryRun: boolean;
    updated: number;
    notFound: number;
    processed: number;
    interrupted: boolean;
    queuedForFetch: number;
    animeBulkUpdated: number;
};


const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
        return;
    }

    const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };

    const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
    }, ms);

    signal?.addEventListener("abort", onAbort, { once: true });
});


const parseRetryAfterMs = (header: string | null) => {
    if (!header) return 5_000;

    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) {
        return Math.ceil(seconds * 1_000);
    }

    const parsedDate = Date.parse(header);
    if (Number.isFinite(parsedDate)) {
        return Math.max(parsedDate - Date.now(), 0);
    }

    return 5_000;
};


const formatDuration = (totalSeconds: number) => {
    const rounded = Math.max(0, Math.round(totalSeconds));
    const hours = Math.floor(rounded / 3600);
    const minutes = Math.floor((rounded % 3600) / 60);
    const seconds = rounded % 60;

    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
};


export async function backfillTvOriginalLanguage(
    db: Database,
    options: BackfillTvOriginalLanguageOptions = {},
): Promise<BackfillTvOriginalLanguageSummary> {
    const rps = options.rps ?? DEFAULT_RPS;
    if (!Number.isFinite(rps) || rps <= 0) {
        throw new Error("--rps must be a positive number.");
    }

    const limit = options.limit;
    if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) {
        throw new Error("--limit must be a positive integer.");
    }

    const dryRun = Boolean(options.dryRun);
    const fetchAllAnime = Boolean(options.fetchAllAnime);
    const mediaTypes: TvMediaType[] = options.mediaTypes?.length
        ? [...new Set(options.mediaTypes)]
        : [MediaType.ANIME, MediaType.SERIES];
    const fetchFn = options.fetchFn ?? fetch;
    const log = options.log ?? console.log;
    const warn = options.warn ?? console.warn;

    const animeBulkCount = mediaTypes.includes(MediaType.ANIME) && !fetchAllAnime
        ? (db.query<{ count: number }, []>(
            `SELECT COUNT(*) AS count FROM anime WHERE ${MISSING_LANGUAGE_CONDITION} AND ${ANIME_JP_CONDITION}`,
        ).get()?.count ?? 0)
        : 0;

    const rowsToFetch: BackfillTargetRow[] = [];

    if (mediaTypes.includes(MediaType.ANIME)) {
        const animeSql = fetchAllAnime
            ? `SELECT id, api_id AS apiId FROM anime WHERE ${MISSING_LANGUAGE_CONDITION} ORDER BY id ASC`
            : `SELECT id, api_id AS apiId FROM anime WHERE ${MISSING_LANGUAGE_CONDITION} AND NOT ${ANIME_JP_CONDITION} ORDER BY id ASC`;
        const animeRows = db.query<{ id: number; apiId: number }, []>(animeSql).all();
        rowsToFetch.push(...animeRows.map(row => ({ ...row, mediaType: MediaType.ANIME })));
    }

    if (mediaTypes.includes(MediaType.SERIES)) {
        const seriesRows = db.query<{ id: number; apiId: number }, []>(
            `SELECT id, api_id AS apiId FROM series WHERE ${MISSING_LANGUAGE_CONDITION} ORDER BY id ASC`,
        ).all();
        rowsToFetch.push(...seriesRows.map(row => ({ ...row, mediaType: MediaType.SERIES })));
    }

    const targets = limit === undefined ? rowsToFetch : rowsToFetch.slice(0, limit);

    if (!dryRun && targets.length > 0 && !options.apiKey) {
        throw new Error("THEMOVIEDB_API_KEY must be set to fetch missing original languages from TMDB.");
    }

    const animeBulkUpdated = !dryRun && animeBulkCount > 0
        ? db.run(`UPDATE anime SET original_language = 'ja' WHERE ${MISSING_LANGUAGE_CONDITION} AND ${ANIME_JP_CONDITION}`).changes
        : animeBulkCount;

    const summary: BackfillTvOriginalLanguageSummary = {
        dryRun,
        interrupted: false,
        animeBulkUpdated,
        queuedForFetch: targets.length,
        processed: 0,
        updated: 0,
        notFound: 0,
        empty: 0,
        errors: 0,
    };

    const animeQueued = targets.filter(row => row.mediaType === MediaType.ANIME).length;
    const seriesQueued = targets.length - animeQueued;

    log(
        `${dryRun ? "[DRY RUN] " : ""}Anime bulk-set to 'ja': ${animeBulkUpdated}; ` +
        `TMDB fetches queued: ${targets.length} (anime=${animeQueued}, series=${seriesQueued}) at <= ${rps} req/s` +
        `${targets.length > 0 ? ` (~${formatDuration(targets.length / rps)})` : ""}.`,
    );

    if (dryRun || targets.length === 0) {
        return summary;
    }

    const apiKey = options.apiKey!;
    const updateStatements: Record<TvMediaType, ReturnType<Database["prepare"]>> = {
        [MediaType.ANIME]: db.prepare(`UPDATE anime SET original_language = ? WHERE id = ? AND ${MISSING_LANGUAGE_CONDITION}`),
        [MediaType.SERIES]: db.prepare(`UPDATE series SET original_language = ? WHERE id = ? AND ${MISSING_LANGUAGE_CONDITION}`),
    };

    const runController = new AbortController();
    const onExternalAbort = () => runController.abort(options.signal?.reason ?? new DOMException("Aborted", "AbortError"));
    if (options.signal) {
        if (options.signal.aborted) {
            onExternalAbort();
        }
        else {
            options.signal.addEventListener("abort", onExternalAbort, { once: true });
        }
    }

    let fatalError: Error | null = null;
    const intervalMs = 1_000 / rps;
    let nextSlotMs = 0;
    let cooldownUntilMs = 0;

    const acquireSlot = async (signal: AbortSignal) => {
        while (true) {
            signal.throwIfAborted();
            const now = Date.now();
            const scheduled = Math.max(now, nextSlotMs, cooldownUntilMs);
            nextSlotMs = scheduled + intervalMs;
            const delay = scheduled - now;

            if (delay > 0) {
                await sleep(delay, signal);
            }

            if (Date.now() >= cooldownUntilMs) return;
        }
    };

    const startedAt = Date.now();
    let lastProgressLogAt = startedAt;

    const maybeLogProgress = (force = false) => {
        const now = Date.now();
        if (!force && summary.processed % PROGRESS_INTERVAL_ROWS !== 0 && now - lastProgressLogAt < PROGRESS_INTERVAL_MS) {
            return;
        }
        lastProgressLogAt = now;
        const elapsedSecs = Math.max((now - startedAt) / 1_000, 0.001);
        const rate = summary.processed / elapsedSecs;
        const remaining = targets.length - summary.processed;
        const eta = rate > 0 ? formatDuration(remaining / rate) : "n/a";
        log(
            `[${summary.processed}/${targets.length}] updated=${summary.updated} ` +
            `notFound=${summary.notFound} empty=${summary.empty} errors=${summary.errors} ` +
            `(${rate.toFixed(1)} req/s, ETA ${eta})`,
        );
    };

    const fetchRowLanguage = async (row: BackfillTargetRow): Promise<FetchRowOutcome | null> => {
        const url = `${TMDB_BASE_URL}/tv/${row.apiId}?api_key=${encodeURIComponent(apiKey)}`;

        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
            await acquireSlot(runController.signal);

            try {
                const requestSignal = AbortSignal.any([runController.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
                const response = await fetchFn(url, { method: "GET", signal: requestSignal });

                if (response.status === 401 || response.status === 403) {
                    await response.body?.cancel();
                    const err = new Error(`TMDB rejected the API key (HTTP ${response.status}).`);
                    fatalError = err;
                    runController.abort(err);
                    return null;
                }

                if (response.status === 404) {
                    await response.body?.cancel();
                    warn(`[not-found] ${row.mediaType} #${row.id} (tmdb:${row.apiId})`);
                    return { kind: "notFound" };
                }

                if (response.status === 429) {
                    const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
                    await response.body?.cancel();
                    const until = Date.now() + retryAfterMs;
                    cooldownUntilMs = Math.max(cooldownUntilMs, until);
                    nextSlotMs = Math.max(nextSlotMs, cooldownUntilMs);

                    if (attempt < MAX_ATTEMPTS) {
                        warn(`[rate-limit] HTTP 429 on ${row.mediaType} #${row.id} (tmdb:${row.apiId}); cooling down for ${Math.ceil(retryAfterMs / 1_000)}s`);
                        continue;
                    }

                    warn(`[error] HTTP 429 persisted for ${row.mediaType} #${row.id} (tmdb:${row.apiId})`);
                    return { kind: "error" };
                }

                if (response.status >= 500) {
                    await response.body?.cancel();
                    if (attempt < MAX_ATTEMPTS) {
                        await sleep(1_000 * 2 ** (attempt - 1), runController.signal);
                        continue;
                    }
                    warn(`[error] HTTP ${response.status} for ${row.mediaType} #${row.id} (tmdb:${row.apiId})`);
                    return { kind: "error" };
                }

                if (!response.ok) {
                    await response.body?.cancel();
                    warn(`[error] HTTP ${response.status} for ${row.mediaType} #${row.id} (tmdb:${row.apiId})`);
                    return { kind: "error" };
                }

                const payload = await response.json() as { original_language?: unknown };
                const language = typeof payload?.original_language === "string" ? payload.original_language.trim() : "";

                if (!language) {
                    warn(`[empty] No original_language returned for ${row.mediaType} #${row.id} (tmdb:${row.apiId})`);
                    return { kind: "empty" };
                }

                return { kind: "updated", language };
            }
            catch (error) {
                if (runController.signal.aborted) {
                    throw error;
                }

                if (attempt < MAX_ATTEMPTS) {
                    await sleep(1_000 * 2 ** (attempt - 1), runController.signal);
                    continue;
                }

                const reason = error instanceof Error ? error.message : String(error);
                warn(`[error] Failed to fetch ${row.mediaType} #${row.id} (tmdb:${row.apiId}): ${reason}`);
                return { kind: "error" };
            }
        }

        return { kind: "error" };
    };

    let cursor = 0;
    const workerCount = Math.min(Math.max(Math.ceil(rps), 1), 5, targets.length);

    try {
        await Promise.all(Array.from({ length: workerCount }, async () => {
            while (!runController.signal.aborted) {
                const index = cursor;
                cursor += 1;
                if (index >= targets.length) return;

                try {
                    const row = targets[index];
                    const outcome = await fetchRowLanguage(row);
                    if (!outcome) return;

                    if (outcome.kind === "updated") {
                        updateStatements[row.mediaType].run(outcome.language, row.id);
                        summary.updated += 1;
                    }
                    else if (outcome.kind === "notFound") {
                        summary.notFound += 1;
                    }
                    else if (outcome.kind === "empty") {
                        summary.empty += 1;
                    }
                    else {
                        summary.errors += 1;
                    }

                    summary.processed += 1;
                    maybeLogProgress();
                }
                catch (error) {
                    if (runController.signal.aborted) return;
                    fatalError = error instanceof Error ? error : new Error(String(error));
                    runController.abort(fatalError);
                    return;
                }
            }
        }));
    }
    finally {
        options.signal?.removeEventListener("abort", onExternalAbort);
        updateStatements[MediaType.ANIME].finalize();
        updateStatements[MediaType.SERIES].finalize();
    }

    if (fatalError) {
        throw fatalError;
    }

    summary.interrupted = Boolean(options.signal?.aborted);
    maybeLogProgress(true);

    return summary;
}


export function createBackfillTvOriginalLanguageCommand() {
    return new Command()
        .name("backfill-tv-original-language")
        .description("Backfill missing original_language on series and anime from TMDB.")
        .option("--db <path>", "SQLite database path (defaults to DATABASE_URL)")
        .addOption(
            new Option("--media-types <types...>", "Media types to backfill")
                .choices([MediaType.SERIES, MediaType.ANIME]),
        )
        .option("--rps <number>", "Maximum TMDB requests per second", String(DEFAULT_RPS))
        .option("--limit <number>", "Maximum TMDB requests to make in this run")
        .option("--fetch-all-anime", "Fetch every anime from TMDB instead of bulk-setting 'ja' for JP/empty origin_country")
        .option("--dry-run", "Show planned updates without modifying the database or calling TMDB")
        .action(async (options) => {
            const configuredPath = options.db ?? process.env.DATABASE_URL;
            if (!configuredPath) {
                throw new Error("Set DATABASE_URL or pass --db <existing SQLite database>.");
            }

            const rps = Number(options.rps);
            const limit = options.limit === undefined ? undefined : Number(options.limit);
            const databasePath = realpathSync(configuredPath);
            const db = new Database(databasePath, options.dryRun ? { readonly: true } : { readwrite: true, create: false });
            const controller = new AbortController();

            const onSignal = (signal: NodeJS.Signals) => {
                if (!controller.signal.aborted) {
                    console.warn(`\nReceived ${signal}; stopping cleanly after in-flight requests...`);
                    controller.abort(new Error(`Interrupted by ${signal}`));
                }
            };

            process.once("SIGINT", onSignal);
            process.once("SIGTERM", onSignal);

            try {
                db.run("PRAGMA busy_timeout = 10000");

                const summary = await backfillTvOriginalLanguage(db, {
                    rps,
                    limit,
                    dryRun: Boolean(options.dryRun),
                    fetchAllAnime: Boolean(options.fetchAllAnime),
                    mediaTypes: options.mediaTypes,
                    apiKey: process.env.THEMOVIEDB_API_KEY,
                    signal: controller.signal,
                });

                if (summary.interrupted) {
                    console.warn("Interrupted before finishing — rerun the same command to resume remaining rows.");
                    process.exitCode = 130;
                }
                else if (!summary.dryRun && (summary.animeBulkUpdated > 0 || summary.updated > 0)) {
                    console.log("Done. Refresh cached platform stats when ready with: bun run cli -- precompute-platform-stats");
                }
            }
            finally {
                process.off("SIGINT", onSignal);
                process.off("SIGTERM", onSignal);
                db.close();
            }
        });
}
