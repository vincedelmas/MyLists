import Database, {SQLiteError} from "bun:sqlite";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getMediaModule} from "@/server/domain/media/media.registries";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {QUERY_SNAPSHOT_LIMITS} from "@/server/mcp/sql-query/query-limits";
import {type QuerySnapshotEntryColumn, querySnapshotTables} from "@/server/mcp/sql-query/query-schema";


export type SnapshotTableSchema = {
    readonly key: string;
    readonly columns: Readonly<Record<string, string>>;
};


export type QuerySnapshot = {
    data: Uint8Array;
    rowCount: number;
    snapshotAt: string;
    extractionMs: number;
};


const commonProjection: Partial<Record<QuerySnapshotEntryColumn, string>> = {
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


export function buildSqliteSnapshot<TTables extends Record<string, SnapshotTableSchema>>({
    source,
    tables,
    views = [],
    limits = QUERY_SNAPSHOT_LIMITS,
    limitLabel = "Query",
    copy,
}: {
    source: Database;
    tables: TTables;
    views?: readonly string[];
    limits?: typeof QUERY_SNAPSHOT_LIMITS;
    limitLabel?: string;
    copy: (ctx: {
        snapshot: Database;
        copyTable: <TTable extends keyof TTables & string>(
            table: TTable,
            sql: string,
            bindings?: Record<string, string | number | null>,
        ) => void;
    }) => void;
}): QuerySnapshot {
    if (!source.filename || source.filename === ":memory:") {
        throw new Error("Snapshot source must be a file-backed SQLite database.");
    }

    const startedAt = performance.now();
    const snapshot = new Database(":memory:");

    let rowCount = 0;
    let snapshotAt = "";
    let attached = false;

    try {
        snapshot.run(`PRAGMA page_size = 4096; PRAGMA max_page_count = ${Math.max(1, Math.floor(limits.maxBytes / 4096))}; PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY;`);

        for (const [table, { columns, key }] of Object.entries(tables)) {
            snapshot.run(`CREATE TABLE ${table} (${Object.entries(columns).map(([column, type]) => `${column} ${type}`).join(", ")}, PRIMARY KEY (${key})) WITHOUT ROWID`);
        }

        for (const viewSql of views) {
            snapshot.run(viewSql);
        }

        const copyTable = <TTable extends keyof TTables & string>(
            table: TTable,
            sql: string,
            bindings?: Record<string, string | number | null>,
        ) => {
            const remaining = limits.maxRows - rowCount;
            const columnList = Object.keys(tables[table].columns).join(", ");
            const insertSql = `INSERT INTO main.${table} (${columnList}) SELECT ${columnList} FROM (${sql}) LIMIT ${remaining + 1}`;
            const stmt = snapshot.prepare(insertSql);
            let changes = 0;
            try {
                changes = (bindings ? stmt.run(bindings) : stmt.run()).changes;
            }
            finally {
                stmt.finalize();
            }
            rowCount += changes;
            if (rowCount > limits.maxRows) {
                throw rpcErrors.BAD_REQUEST({ message: `${limitLabel} snapshot exceeds the ${limits.maxRows} row limit.` });
            }
        };

        snapshot.run("ATTACH DATABASE ? AS src", [source.filename]);
        attached = true;
        snapshot.run("PRAGMA busy_timeout = 10000");

        snapshot.transaction(() => {
            snapshotAt = new Date().toISOString();
            copy({ snapshot, copyTable });
        }).deferred();

        snapshot.run("DETACH DATABASE src");
        attached = false;

        const data = snapshot.serialize();

        if (data.byteLength > limits.maxBytes) {
            throw rpcErrors.BAD_REQUEST({ message: `${limitLabel} snapshot exceeds the ${limits.maxBytes} byte limit.` });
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
            throw rpcErrors.BAD_REQUEST({ message: `${limitLabel} snapshot exceeds the ${limits.maxBytes} byte limit.` });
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


export function buildQuerySnapshot(source: Database, userId: number, limits = QUERY_SNAPSHOT_LIMITS): QuerySnapshot {
    const bindings = { $userId: userId };
    const ownerProfileCte = `WITH owner_profile AS (
        SELECT id AS profile_id, name AS username, rating_system
        FROM src.user WHERE id = $userId
    )`;

    return buildSqliteSnapshot({
        source,
        limits,
        tables: querySnapshotTables,
        views: ["CREATE VIEW my_entries AS SELECT * FROM entries"],
        copy: ({ snapshot, copyTable }) => {
            const userExists = snapshot.query("SELECT 1 FROM src.user WHERE id = $userId").get(bindings);
            const activeTypes = userExists
                ? new Set((snapshot.query("SELECT media_type FROM src.user_media_settings WHERE user_id = $userId AND active = 1").values(bindings) as [string][]).map(([mt]) => mt))
                : new Set<string>();

            const copyRows = (table: keyof typeof querySnapshotTables, sql: string) => copyTable(table, sql, bindings);

            copyRows("profiles", `${ownerProfileCte} SELECT * FROM owner_profile`);

            for (const type of ALL_MEDIA_TYPES) {
                if (!activeTypes.has(type)) continue;

                const { columns, people, attributes, activityTitleSql, extraTables } = getMediaModule(type).definition.snapshot;
                const activeLists = `FROM src.${type}_list l WHERE l.user_id = $userId`;
                const activeActivity = `FROM src.user_media_monthly_activity a
                    WHERE a.user_id = $userId AND a.media_type = '${type}' AND a.hidden = 0`;

                const scopedMedia = `WITH scoped_media AS (
                    SELECT l.media_id ${activeLists}
                    UNION SELECT a.media_id ${activeActivity}
                )`;

                const projection = { ...commonProjection, ...columns, media_type: `'${type}'` };

                copyRows("entries", `SELECT ${Object.keys(querySnapshotTables.entries.columns).map(column => `${projection[column as QuerySnapshotEntryColumn] ?? "NULL"} AS ${column}`).join(", ")}
                    FROM src.${type}_list l JOIN src.${type} m ON m.id = l.media_id WHERE l.user_id = $userId`);

                copyRows("labels", `SELECT l.user_id AS profile_id, '${type}' AS media_type, l.media_id, tag.name
                    FROM src.${type}_list l
                    JOIN src.${type}_tags t ON t.list_id = l.id
                    JOIN src.media_tags tag ON tag.id = t.tag_id
                    WHERE l.user_id = $userId`);

                copyRows("activity", `SELECT a.user_id AS profile_id, a.media_type, a.media_id,
                    ${activityTitleSql ?? `(SELECT name FROM src.${type} WHERE id = a.media_id)`} AS title,
                    a.month_bucket, a.progress_gained, a.redo_gained, a.had_completion, a.last_activity_at ${activeActivity}`);

                for (const extra of extraTables ?? []) {
                    copyRows(extra.table, extra.sql);
                }

                copyRows("media_genres", `${scopedMedia} SELECT '${type}' AS media_type, f.media_id, f.name
                    FROM src.${type}_genre f JOIN scoped_media v ON v.media_id = f.media_id`);

                for (const [table, facets, roleColumn] of [["media_people", people, "role"], ["media_attributes", attributes, "kind"]] as const) {
                    for (const { table: facetTable, column, fromList, role, condition } of facets) {
                        copyRows(table, facetTable
                            ? `${scopedMedia} SELECT DISTINCT '${type}' AS media_type, f.media_id, '${role}' AS ${roleColumn}, f.name
                                FROM src.${facetTable} f JOIN scoped_media v ON v.media_id = f.media_id ${condition ? `WHERE ${condition}` : ""}`
                            : fromList
                                ? `SELECT DISTINCT '${type}' AS media_type, l.media_id, '${role}' AS ${roleColumn}, l.${column} AS name
                                    FROM src.${type}_list l WHERE l.user_id = $userId AND l.${column} IS NOT NULL AND l.${column} <> ''`
                                : `${scopedMedia} SELECT '${type}' AS media_type, m.id AS media_id, '${role}' AS ${roleColumn}, m.${column} AS name
                                    FROM src.${type} m JOIN scoped_media v ON v.media_id = m.id WHERE m.${column} IS NOT NULL AND m.${column} <> ''`);
                    }
                }
            }
        },
    });
}
