import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {QUERY_SNAPSHOT_LIMITS} from "@/server/mcp/sql-query/query-limits";
import Database, {SQLiteError, type SQLQueryBindings} from "bun:sqlite";
import {querySnapshotTables} from "@/server/mcp/sql-query/query-schema";


type EntryColumn = keyof typeof querySnapshotTables.entries.columns;


type Facet = {
    role: string;
    table?: string;
    column?: string;
    fromList?: boolean;
    condition?: string;
};


type MediaProjection = {
    type: string;
    people: Facet[];
    attributes: Facet[];
    columns: Partial<Record<EntryColumn, string>>;
};


type QuerySnapshot = {
    data: Uint8Array;
    rowCount: number;
    snapshotAt: string;
    extractionMs: number;
};


const commonProjection: Partial<Record<EntryColumn, string>> = {
    title: "m.name",
    status: "l.status",
    rating: "l.rating",
    comment: "l.comment",
    media_id: "l.media_id",
    favorite: "l.favorite",
    added_at: "l.added_at",
    synopsis: "m.synopsis",
    profile_id: "l.user_id",
    last_updated: "l.last_updated",
    release_date: "m.release_date",
};


const tvProjection: Partial<Record<EntryColumn, string>> = {
    redo: "l.redo",
    progress_total: "l.total",
    duration_minutes: "m.duration",
    language: "m.original_language",
    catalog_rating: "m.vote_average",
    total_seasons: "m.total_seasons",
    original_title: "m.original_name",
    catalog_vote_count: "m.vote_count",
    total_episodes: "m.total_episodes",
    current_season: "l.current_season",
    current_episode: "l.current_episode",
};


const mediaProjections: MediaProjection[] = [
    {
        type: "movies",
        columns: {
            redo: "l.redo",
            budget: "m.budget",
            revenue: "m.revenue",
            progress_total: "l.total",
            duration_minutes: "m.duration",
            language: "m.original_language",
            catalog_rating: "m.vote_average",
            original_title: "m.original_name",
            catalog_vote_count: "m.vote_count",
        },
        people: [
            { table: "movies_actors", role: "actor" },
            { column: "director_name", role: "director" },
            { column: "compositor_name", role: "composer" },
        ],
        attributes: [],
    },
    ...["series", "anime"].map(type => ({
        type, columns: tvProjection,
        people: [
            { table: `${type}_actors`, role: "actor" },
            { column: "created_by", role: "creator" },
        ],
        attributes: [
            { table: `${type}_network`, role: "network" },
            { column: "origin_country", role: "country" },
            { column: "prod_status", role: "production_status" },
        ],
    })),
    {
        type: "games",
        columns: {
            platform: "l.platform",
            playtime_minutes: "l.playtime",
            catalog_rating: "m.vote_average",
            catalog_vote_count: "m.vote_count",
            hltb_main_hours: "m.hltb_main_time",
            achievements_total: "l.achievements_total",
            achievements_unlocked: "l.achievements_unlocked",
            hltb_main_extra_hours: "m.hltb_main_and_extra_time",
            hltb_completionist_hours: "m.hltb_total_complete_time",
        },
        people: [
            { table: "games_companies", role: "developer", condition: "f.developer = 1" },
            { table: "games_companies", role: "publisher", condition: "f.publisher = 1" },
        ],
        attributes: [
            { column: "game_modes", role: "game_mode" },
            { column: "game_engine", role: "game_engine" },
            { table: "games_platforms", role: "available_platform" },
            { column: "player_perspective", role: "player_perspective" },
        ],
    },
    {
        type: "books",
        columns: {
            redo: "l.redo",
            title: "l.custom_title",
            progress_total: "l.total",
            page_count: "l.custom_pages",
            language: "l.custom_language",
            current_page: "l.actual_page",
            release_date: "l.custom_release_date",
        },
        people: [{ table: "books_authors", role: "author" }],
        attributes: [{ column: "custom_publisher", role: "publisher", fromList: true }],
    },
    {
        type: "manga",
        columns: {
            redo: "l.redo",
            volume_count: "m.volumes",
            progress_total: "l.total",
            chapter_count: "m.chapters",
            catalog_rating: "m.vote_average",
            original_title: "m.original_name",
            catalog_vote_count: "m.vote_count",
            current_chapter: "l.current_chapter"
        },
        people: [{ table: "manga_authors", role: "author" }],
        attributes: [
            { column: "publishers", role: "publisher" },
            { column: "prod_status", role: "production_status" },
        ],
    },
];


export function buildQuerySnapshot(source: Database, userId: number, limits = QUERY_SNAPSHOT_LIMITS): QuerySnapshot {
    const startedAt = performance.now();
    const snapshot = new Database(":memory:");

    let rowCount = 0;
    let snapshotAt = "";
    let attached = false;
    const bindings = { $userId: userId };
    const canAttach = Boolean(source.filename) && source.filename !== ":memory:" && !source.inTransaction;

    try {
        snapshot.run(`PRAGMA page_size = 4096; PRAGMA max_page_count = ${Math.max(1, Math.floor(limits.maxBytes / 4096))}; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY;`);

        for (const [table, { columns, key }] of Object.entries(querySnapshotTables)) {
            snapshot.run(`CREATE TABLE ${table} (${Object.entries(columns).map(([column, type]) => `${column} ${type}`).join(", ")}, PRIMARY KEY (${key})) WITHOUT ROWID`);
        }

        snapshot.run("CREATE VIEW my_entries AS SELECT * FROM entries");

        const s = canAttach ? "src." : "";
        const ownerProfileCte = `WITH owner_profile AS (
            SELECT id AS profile_id, name AS username, rating_system
            FROM ${s}user WHERE id = $userId
        )`;

        const copyViaAttach = (table: keyof typeof querySnapshotTables, sql: string) => {
            const remaining = limits.maxRows - rowCount;
            const columns = Object.keys(querySnapshotTables[table].columns);
            const columnList = columns.join(", ");
            const insertSql = `INSERT INTO main.${table} (${columnList}) SELECT ${columnList} FROM (${sql}) LIMIT ${remaining + 1}`;
            const stmt = snapshot.prepare<unknown, typeof bindings>(insertSql);
            let changes = 0;
            try {
                changes = stmt.run(bindings).changes;
            }
            finally {
                stmt.finalize();
            }
            rowCount += changes;
            if (rowCount > limits.maxRows) {
                throw rpcErrors.BAD_REQUEST({ message: `Query snapshot exceeds the ${limits.maxRows} row limit.` });
            }
        };

        const copyViaBatch = (table: keyof typeof querySnapshotTables, sql: string) => {
            const columns = Object.keys(querySnapshotTables[table].columns);
            const columnList = columns.join(", ");
            const batchSize = Math.max(1, Math.min(250, Math.floor(32000 / columns.length)));
            const rowPlaceholder = `(${columns.map(() => "?").join(", ")})`;
            const select = source.prepare<SQLQueryBindings[], typeof bindings>(`SELECT ${columnList} FROM (${sql})`);
            let fullBatchInsert: ReturnType<Database["prepare"]> | null = null;
            const batchParams: SQLQueryBindings[] = [];
            let batchRows = 0;

            const flush = () => {
                if (batchRows === 0) return;
                if (batchRows === batchSize) {
                    fullBatchInsert ??= snapshot.prepare(
                        `INSERT INTO ${table} (${columnList}) VALUES ${Array.from({ length: batchSize }, () => rowPlaceholder).join(", ")}`,
                    );
                    fullBatchInsert.run(...batchParams);
                }
                else {
                    const tail = snapshot.prepare(
                        `INSERT INTO ${table} (${columnList}) VALUES ${Array.from({ length: batchRows }, () => rowPlaceholder).join(", ")}`,
                    );
                    try {
                        tail.run(...batchParams);
                    }
                    finally {
                        tail.finalize();
                    }
                }
                batchParams.length = 0;
                batchRows = 0;
            };

            try {
                const rows = select.values(bindings);
                if (rowCount + rows.length > limits.maxRows) {
                    throw rpcErrors.BAD_REQUEST({ message: `Query snapshot exceeds the ${limits.maxRows} row limit.` });
                }
                rowCount += rows.length;

                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i]!;
                    for (let j = 0; j < columns.length; j++) {
                        batchParams.push(row[j]!);
                    }
                    if (++batchRows === batchSize) flush();
                }
                flush();
            }
            finally {
                (fullBatchInsert as ReturnType<Database["prepare"]> | null)?.finalize();
                select.finalize();
            }
        };

        const copyAll = (copyRows: (table: keyof typeof querySnapshotTables, sql: string) => void, activeTypes: Set<string>) => {
            copyRows("profiles", `${ownerProfileCte} SELECT * FROM owner_profile`);

            for (const { type, columns, people, attributes } of mediaProjections) {
                if (!activeTypes.has(type)) continue;

                const activeLists = `FROM ${s}${type}_list l WHERE l.user_id = $userId`;
                const activeActivity = `FROM ${s}user_media_monthly_activity a
                    WHERE a.user_id = $userId AND a.media_type = '${type}' AND a.hidden = 0`;

                const scopedMedia = `WITH scoped_media AS (
                    SELECT l.media_id ${activeLists}
                    UNION SELECT a.media_id ${activeActivity}
                )`;

                const projection = { ...commonProjection, ...columns, media_type: `'${type}'` };

                copyRows("entries", `SELECT ${Object.keys(querySnapshotTables.entries.columns).map(column => `${projection[column as EntryColumn] ?? "NULL"} AS ${column}`).join(", ")}
                    FROM ${s}${type}_list l JOIN ${s}${type} m ON m.id = l.media_id WHERE l.user_id = $userId`);

                copyRows("labels", `SELECT l.user_id AS profile_id, '${type}' AS media_type, l.media_id, tag.name
                    FROM ${s}${type}_list l
                    JOIN ${s}${type}_tags t ON t.list_id = l.id
                    JOIN ${s}media_tags tag ON tag.id = t.tag_id
                    WHERE l.user_id = $userId`);

                copyRows("activity", `SELECT a.user_id AS profile_id, a.media_type, a.media_id,
                    ${type === "books"
                    ? `COALESCE((SELECT custom_title FROM ${s}books_list WHERE user_id = a.user_id AND media_id = a.media_id), (SELECT name FROM ${s}books WHERE id = a.media_id))`
                    : `(SELECT name FROM ${s}${type} WHERE id = a.media_id)`} AS title,
                    a.month_bucket, a.progress_gained, a.redo_gained, a.had_completion, a.last_activity_at ${activeActivity}`);

                if (type === "series" || type === "anime") {
                    copyRows("seasons", `SELECT l.user_id AS profile_id, '${type}' AS media_type, l.media_id,
                        r.season, r.rating, r.redo, e.episodes AS episode_count
                        FROM ${s}${type}_list l
                        JOIN ${s}${type}_list_seasons r ON r.list_id = l.id
                        LEFT JOIN ${s}${type}_episodes_per_season e ON e.media_id = l.media_id AND e.season = r.season
                        WHERE l.user_id = $userId`);
                }

                copyRows("media_genres", `${scopedMedia} SELECT '${type}' AS media_type, f.media_id, f.name
                    FROM ${s}${type}_genre f JOIN scoped_media v ON v.media_id = f.media_id`);

                for (const [table, facets, roleColumn] of [["media_people", people, "role"], ["media_attributes", attributes, "kind"]] as const) {
                    for (const { table: facetTable, column, fromList, role, condition } of facets) {
                        copyRows(table, facetTable
                            ? `${scopedMedia} SELECT DISTINCT '${type}' AS media_type, f.media_id, '${role}' AS ${roleColumn}, f.name
                                FROM ${s}${facetTable} f JOIN scoped_media v ON v.media_id = f.media_id ${condition ? `WHERE ${condition}` : ""}`
                            : fromList
                                ? `SELECT DISTINCT '${type}' AS media_type, l.media_id, '${role}' AS ${roleColumn}, l.${column} AS name
                                    FROM ${s}${type}_list l WHERE l.user_id = $userId AND l.${column} IS NOT NULL AND l.${column} <> ''`
                                : `${scopedMedia} SELECT '${type}' AS media_type, m.id AS media_id, '${role}' AS ${roleColumn}, m.${column} AS name
                                    FROM ${s}${type} m JOIN scoped_media v ON v.media_id = m.id WHERE m.${column} IS NOT NULL AND m.${column} <> ''`);
                    }
                }
            }
        };

        if (canAttach) {
            snapshot.run("ATTACH DATABASE ? AS src", [source.filename]);
            attached = true;
            snapshot.run("PRAGMA busy_timeout = 10000");

            snapshot.transaction(() => {
                snapshotAt = new Date().toISOString();
                const userExists = snapshot.query("SELECT 1 FROM src.user WHERE id = $userId").get(bindings);
                const activeTypes = userExists
                    ? new Set((snapshot.query("SELECT media_type FROM src.user_media_settings WHERE user_id = $userId AND active = 1").values(bindings) as [string][]).map(([mt]) => mt))
                    : new Set<string>();
                copyAll(copyViaAttach, activeTypes);
            }).deferred();
        }
        else {
            source.transaction(() => {
                snapshotAt = new Date().toISOString();
                const userExists = source.query("SELECT 1 FROM user WHERE id = $userId").get(bindings);
                const activeTypes = userExists
                    ? new Set((source.query("SELECT media_type FROM user_media_settings WHERE user_id = $userId AND active = 1").values(bindings) as [string][]).map(([mt]) => mt))
                    : new Set<string>();
                snapshot.transaction(() => {
                    copyAll(copyViaBatch, activeTypes);
                })();
            }).deferred();
        }

        if (attached) {
            snapshot.run("DETACH DATABASE src");
            attached = false;
        }

        const data = snapshot.serialize();

        if (data.byteLength > limits.maxBytes) {
            throw rpcErrors.BAD_REQUEST({ message: `Query snapshot exceeds the ${limits.maxBytes} byte limit.` });
        }

        return {
            data,
            rowCount,
            snapshotAt,
            extractionMs: performance.now() - startedAt,
        };
    }
    catch (error) {
        if (error instanceof SQLiteError && error.code === "SQLITE_FULL") {
            throw rpcErrors.BAD_REQUEST({ message: `Query snapshot exceeds the ${limits.maxBytes} byte limit.` });
        }

        throw error;
    }
    finally {
        if (attached) {
            try { snapshot.run("DETACH DATABASE src"); } catch {}
        }
        snapshot.close();
    }
}
