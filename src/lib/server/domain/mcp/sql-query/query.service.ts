import Database from "bun:sqlite";
import {serverEnv} from "@/env/server";
import {FormattedError} from "@/lib/utils/error-classes";
import {QUERY_LIMITS} from "@/lib/utils/mcp/query-limits";
import {validateQuerySql} from "@/lib/server/domain/mcp/sql-query/query-validation";
import {buildQuerySnapshot} from "@/lib/server/domain/mcp/sql-query/query-snapshot";
import {executeSnapshotQuery, type QueryParameters} from "@/lib/server/domain/mcp/sql-query/query-executor";


type SnapshotQueryInput = {
    sql: string;
    userId: number;
    maxRows: number;
    parameters?: QueryParameters;
};

type SnapshotBuildResult = {
    data: Uint8Array;
    rowCount: number;
    snapshotAt: string;
    extractionMs: number;
};


export const createSnapshotQueryRunner = ({
    busyMessage,
    buildSnapshot,
}: {
    busyMessage: string;
    buildSnapshot: (source: Database, userId: number) => SnapshotBuildResult;
}) => {
    const activeQueries = new Set<number>();

    return async (input: SnapshotQueryInput, sourceDb?: Database) => {
        const startedAt = performance.now();
        const sql = validateQuerySql(input.sql);

        if (activeQueries.has(input.userId) || activeQueries.size >= QUERY_LIMITS.maxConcurrentQueries) {
            throw new FormattedError(busyMessage);
        }

        activeQueries.add(input.userId);

        try {
            const ownedSource = sourceDb ? null : new Database(serverEnv.DATABASE_URL, { readonly: true });
            try {
                const source = sourceDb ?? ownedSource!;
                if (ownedSource) ownedSource.run("PRAGMA busy_timeout = 1000");

                const snapshot = buildSnapshot(source, input.userId);
                const result = await executeSnapshotQuery(snapshot.data, { ...input, sql });

                return {
                    rows: result.rows,
                    columns: result.columns,
                    truncated: result.truncated,
                    snapshotAt: snapshot.snapshotAt,
                    snapshotRows: snapshot.rowCount,
                    snapshotBytes: snapshot.data.byteLength,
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
            activeQueries.delete(input.userId);
        }
    };
};


export const runMyListsQuery = createSnapshotQueryRunner({
    buildSnapshot: buildQuerySnapshot,
    busyMessage: "An insight query is already running or the query service is busy. Try again shortly.",
});
