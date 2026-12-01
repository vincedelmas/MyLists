import {serverEnv} from "@/env/server";
import {FormattedError} from "@/lib/utils/error-classes";
import Database, {SQLiteError, type SQLQueryBindings} from "bun:sqlite";
import {booksDefinition} from "@/lib/media-definitions/books/books.definition";
import {QUERY_LIMITS, QUERY_SNAPSHOT_LIMITS} from "@/lib/utils/mcp/query-limits";
import {validateQuerySql} from "@/lib/server/domain/mcp/sql-query/query-validation";
import {executeSnapshotQuery, type QueryParameters} from "@/lib/server/domain/mcp/sql-query/query-executor";


const adminBooksSnapshotTables = {
    books: {
        key: "id",
        columns: {
            id: "INTEGER NOT NULL",
            api_id: "TEXT NOT NULL",
            name: "TEXT NOT NULL",
            pages: "INTEGER NOT NULL",
            language: "TEXT",
            publishers: "TEXT",
            release_date: "TEXT",
            image_cover: "TEXT NOT NULL",
            synopsis: "TEXT",
            users_count: "INTEGER NOT NULL",
        },
        query: `SELECT b.id, b.api_id, b.name, b.pages, b.language, b.publishers, b.release_date, b.image_cover, b.synopsis,
            (SELECT COUNT(*) FROM books_list l WHERE l.media_id = b.id) AS users_count
            FROM books b`,
    },
    books_authors: {
        key: "media_id, name",
        columns: {
            media_id: "INTEGER NOT NULL",
            name: "TEXT NOT NULL",
        },
        query: "SELECT media_id, name FROM books_authors",
    },
    books_genre: {
        key: "media_id, name",
        columns: {
            media_id: "INTEGER NOT NULL",
            name: "TEXT NOT NULL",
        },
        query: "SELECT media_id, name FROM books_genre",
    },
    book_curation_suggestion: {
        key: "id",
        columns: {
            id: "INTEGER NOT NULL",
            kind: "TEXT NOT NULL",
            dedupe_key: "TEXT NOT NULL",
            payload: "TEXT NOT NULL",
            reason: "TEXT",
            status: "TEXT NOT NULL",
            created_at: "TEXT NOT NULL",
            reviewed_at: "TEXT",
        },
        query: "SELECT id, kind, dedupe_key, payload, reason, status, created_at, reviewed_at FROM book_curation_suggestion",
    },
    book_curation_review: {
        key: "book_id",
        columns: {
            book_id: "INTEGER NOT NULL",
            reviewed_at: "TEXT NOT NULL",
        },
        query: "SELECT book_id, reviewed_at FROM book_curation_review",
    },
} as const;


export const ADMIN_BOOKS_QUERY_SCHEMA = [
    "Read-only SQLite snapshot of the MyLists book catalog and curation state (catalog & curation tables only; no user/auth tables).",
    ...Object.entries(adminBooksSnapshotTables).map(([name, { columns, key }]) =>
        `${name} (${Object.entries(columns).map(([column, type]) => `${column} ${type}`).join(", ")}); PRIMARY KEY (${key}).`,
    ),
    "books.image_cover = 'default.jpg' means the book has no cover yet.",
    "book_curation_review tracks books already inspected by curation runs (LEFT JOIN book_curation_review r ON r.book_id = b.id WHERE r.book_id IS NULL finds unreviewed books).",
    "book_curation_suggestion.kind is 'book_merge' | 'author_merge' | 'book_cover'; status is 'pending' | 'dismissed'; payload is JSON (use json_extract(payload, '$.bookId') etc.).",
    `Allowed book genres (max ${booksDefinition.maxGenres} per book): ${booksDefinition.genres.join(", ")}.`,
].join("\n");


type AdminBooksQueryInput = {
    sql: string;
    userId: number;
    maxRows: number;
    parameters?: QueryParameters;
};


const activeAdminQueries = new Set<number>();


function buildAdminBooksSnapshot(source: Database, limits = QUERY_SNAPSHOT_LIMITS) {
    const startedAt = performance.now();
    const snapshot = new Database(":memory:");
    let rowCount = 0;
    let snapshotAt = "";

    try {
        snapshot.run(`PRAGMA page_size = 4096; PRAGMA max_page_count = ${Math.max(1, Math.floor(limits.maxBytes / 4096))}`);

        for (const [table, { columns, key }] of Object.entries(adminBooksSnapshotTables)) {
            snapshot.run(
                `CREATE TABLE ${table} (${Object.entries(columns).map(([col, type]) => `${col} ${type}`).join(", ")}, PRIMARY KEY (${key})) WITHOUT ROWID`,
            );
        }

        source.transaction(() => {
            snapshotAt = new Date().toISOString();

            snapshot.transaction(() => {
                for (const [table, { columns, query }] of Object.entries(adminBooksSnapshotTables)) {
                    const colNames = Object.keys(columns);
                    const insert = snapshot.prepare(`INSERT INTO ${table} (${colNames.join(", ")}) VALUES (${colNames.map(() => "?").join(", ")})`);
                    const select = source.prepare<Record<string, SQLQueryBindings>, []>(query);

                    try {
                        for (const row of select.iterate()) {
                            if (++rowCount > limits.maxRows) {
                                throw new FormattedError(`Catalog snapshot exceeds the ${limits.maxRows} row limit.`);
                            }
                            insert.run(...colNames.map(col => row[col]));
                        }
                    }
                    finally {
                        select.finalize();
                        insert.finalize();
                    }
                }
            })();
        }).deferred();

        const data = snapshot.serialize();
        if (data.byteLength > limits.maxBytes) {
            throw new FormattedError(`Catalog snapshot exceeds the ${limits.maxBytes} byte limit.`);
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
            throw new FormattedError(`Catalog snapshot exceeds the ${limits.maxBytes} byte limit.`);
        }
        throw error;
    }
    finally {
        snapshot.close();
    }
}


export const runAdminBooksQuery = async (input: AdminBooksQueryInput, sourceDb?: Database) => {
    const startedAt = performance.now();
    const sql = validateQuerySql(input.sql);

    if (activeAdminQueries.has(input.userId) || activeAdminQueries.size >= QUERY_LIMITS.maxConcurrentQueries) {
        throw new FormattedError("A catalog query is already running or the query service is busy. Try again shortly.");
    }

    activeAdminQueries.add(input.userId);

    try {
        const ownedSource = sourceDb ? null : new Database(serverEnv.DATABASE_URL, { readonly: true });
        try {
            const source = sourceDb ?? ownedSource!;
            if (ownedSource) ownedSource.run("PRAGMA busy_timeout = 1000");

            const snapshot = buildAdminBooksSnapshot(source);
            const result = await executeSnapshotQuery(snapshot.data, { ...input, sql });

            return {
                rows: result.rows,
                columns: result.columns,
                truncated: result.truncated,
                snapshotAt: snapshot.snapshotAt,
                snapshotRows: snapshot.rowCount,
                timings: {
                    queryMs: result.queryMs,
                    snapshotMs: snapshot.extractionMs,
                    totalMs: performance.now() - startedAt,
                },
            };
        }
        finally {
            ownedSource?.close();
        }
    }
    finally {
        activeAdminQueries.delete(input.userId);
    }
};
