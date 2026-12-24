import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {MAX_QUERY_SQL_LENGTH} from "@/server/mcp/sql-query/query-limits";
import {parseStmt, traverse, type ParseStmtResult} from "sqlite3-parser";


const blockedFunctions = new Set(["load_extension", "readfile", "writefile"]);


const rejectFileAccess = (name: string) => {
    if (blockedFunctions.has(name.toLowerCase())) {
        throw rpcErrors.BAD_REQUEST({ message: `Function ${name} is unavailable in analytics queries.` });
    }
};


export function validateQuerySql(sql: string): string {
    if (sql.length > MAX_QUERY_SQL_LENGTH) {
        throw rpcErrors.BAD_REQUEST({ message: `SQL must contain at most ${MAX_QUERY_SQL_LENGTH} characters.` });
    }
    if (sql.includes("\0")) {
        throw rpcErrors.BAD_REQUEST({ message: "SQL cannot contain null characters." });
    }

    let result: ParseStmtResult;
    try {
        result = parseStmt(sql);
    }
    catch {
        throw rpcErrors.BAD_REQUEST({ message: "SQL could not be parsed. Use a single SQLite SELECT statement." });
    }

    if (result.status === "error") {
        throw rpcErrors.BAD_REQUEST({ message: `Invalid SQLite query: ${result.errors[0].message}` });
    }

    if (result.root.type !== "SelectStmt" || result.root.body.select.type !== "SelectFrom") {
        throw rpcErrors.BAD_REQUEST({ message: "Only a single SELECT statement is allowed." });
    }

    // Snapshot enforces ownership. Let SQLite resolve tables and CTEs;
    // keep only restrictions that prevent access outside the snapshot.
    traverse(result.root, {
        nodes: {
            FunctionCallExpr(node) {
                rejectFileAccess(node.name.name);
            },
            FunctionCallStarExpr(node) {
                rejectFileAccess(node.name.name);
            },
            VariableExpr(node) {
                if (!/^\$[A-Za-z_][A-Za-z0-9_]*$/.test(node.name)) {
                    throw rpcErrors.BAD_REQUEST({ message: "Use named SQL parameters such as $rating; supply their values in parameters." });
                }
            },
        },
    });

    return sql;
}
