import type {ToolContext} from "@/server/mcp/tool-context";
import {QUERY_LIMITS} from "@/server/mcp/sql-query/query-limits";
import {QUERY_SCHEMA} from "@/server/mcp/sql-query/query-schema";
import * as queryService from "@/server/mcp/sql-query/query.service";
import {myListsQueryInputSchema} from "@/server/mcp/tools/tool-schemas";


export const registerQueryTools = ({ register, userId }: ToolContext) => {
    register("query_mylists", {
        inputSchema: myListsQueryInputSchema,
        description: [
            "Query the connected user's own media data and catalog metadata with read-only SQLite.",
            "Call action=schema first, then action=sql with one SELECT (CTEs allowed).",
            "Bind $name as parameters={name:value}.",
            `maxRows defaults to ${QUERY_LIMITS.defaultRows} (maximum ${QUERY_LIMITS.maxRows}).`,
            "Rows are arrays in columns order; truncated means the result is incomplete.",
        ].join(", "),
    }, ({ action, sql, parameters, maxRows }) => {
        if (action === "schema") {
            return { schema: QUERY_SCHEMA };
        }

        return queryService.runMyListsQuery({
            userId,
            sql: sql!,
            parameters,
            maxRows: maxRows ?? QUERY_LIMITS.defaultRows,
        });
    });
};
