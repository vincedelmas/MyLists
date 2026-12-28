import type Database from "bun:sqlite";
import * as queryService from "@/server/mcp/sql-query/query.service";
import {buildSqliteSnapshot} from "@/server/mcp/sql-query/query-snapshot";
import {booksDefinition} from "@/shared/media-definitions/books.definition";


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
            (SELECT COUNT(*) FROM src.books_list l WHERE l.media_id = b.id) AS users_count
            FROM src.books b`,
    },
    books_authors: {
        key: "media_id, name",
        columns: {
            media_id: "INTEGER NOT NULL",
            name: "TEXT NOT NULL",
        },
        query: "SELECT media_id, name FROM src.books_authors",
    },
    books_genre: {
        key: "media_id, name",
        columns: {
            media_id: "INTEGER NOT NULL",
            name: "TEXT NOT NULL",
        },
        query: "SELECT media_id, name FROM src.books_genre",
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
        query: "SELECT id, kind, dedupe_key, payload, reason, status, created_at, reviewed_at FROM src.book_curation_suggestion",
    },
} as const;


export const ADMIN_BOOKS_QUERY_SCHEMA = [
    "Read-only SQLite snapshot of the MyLists book catalog and curation state (catalog & curation tables only; no user/auth tables).",
    ...Object.entries(adminBooksSnapshotTables).map(([name, { columns, key }]) =>
        `${name} (${Object.entries(columns).map(([column, type]) => `${column} ${type}`).join(", ")}); PRIMARY KEY (${key}).`,
    ),
    "books.image_cover = 'default.jpg' means the book has no cover yet.",
    "book_curation_suggestion.kind is 'book_merge' | 'author_merge'; status is 'pending' | 'dismissed'; payload is JSON (use json_extract(payload, '$.targetBookId') etc.).",
    `Allowed book genres (max ${booksDefinition.maxGenres} per book): ${booksDefinition.genres.join(", ")}.`,
].join("\n");


function buildAdminBooksSnapshot(source: Database) {
    return buildSqliteSnapshot({
        source,
        limitLabel: "Catalog",
        tables: adminBooksSnapshotTables,
        copy: ({ copyTable }) => {
            for (const [table, { query }] of Object.entries(adminBooksSnapshotTables)) {
                copyTable(table as keyof typeof adminBooksSnapshotTables, query);
            }
        },
    });
}


export const runAdminBooksQuery = queryService.createSnapshotQueryRunner({
    buildSnapshot: (source) => buildAdminBooksSnapshot(source),
    busyMessage: "A catalog query is already running or the query service is busy. Try again shortly.",
});
