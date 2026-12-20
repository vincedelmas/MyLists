import * as z from "zod";
import {clientEnv} from "@/env/client";
import {RoleType} from "@/lib/utils/enums";
import {QUERY_LIMITS} from "@/lib/utils/mcp/query-limits";
import type {ToolContext} from "@/lib/server/core/mcp/tool-context";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/lib/server/core/mcp/config";
import {AdminBookCurationRepository} from "@/lib/server/domain/admin/admin-book-curation.repository";
import {ADMIN_BOOKS_QUERY_SCHEMA, runAdminBooksQuery} from "@/lib/server/domain/mcp/sql-query/admin-books-query";
import {adminProposeBookCurationInputSchema, adminUpdateBooksInputSchema, myListsQueryInputSchema} from "@/lib/schemas/tool-schemas";


export const registerAdminBookCurationTools = (context: ToolContext, server: McpServer) => {
    if (context.role !== RoleType.ADMIN) return;

    const { register, scopes, userId } = context;

    register("admin_query_books", {
        inputSchema: myListsQueryInputSchema,
        description: [
            "Admin only. Query the full MyLists book catalog and curation state with read-only SQLite.",
            "Call action=schema first to inspect tables and allowed genres, then action=sql with one SELECT (CTEs allowed).",
            "Bind $name as parameters={name:value}.",
            `maxRows defaults to ${QUERY_LIMITS.defaultRows} (maximum ${QUERY_LIMITS.maxRows}).`,
        ].join(" "),
    }, ({ action, sql, parameters, maxRows }) => {
        if (action === "schema") {
            return { schema: ADMIN_BOOKS_QUERY_SCHEMA };
        }

        return runAdminBooksQuery({
            userId,
            sql: sql!,
            parameters,
            maxRows: maxRows ?? QUERY_LIMITS.defaultRows,
        });
    });

    register("admin_update_books", {
        write: true,
        inputSchema: adminUpdateBooksInputSchema,
        annotations: { idempotentHint: true, destructiveHint: false },
        description: [
            "Admin only. Directly update trusted book metadata (genres and/or cleaned synopsis).",
            "Only pass genres from the allowed book genre list returned by admin_query_books(action='schema').",
        ].join(" "),
    }, (data) => AdminBookCurationRepository.updateBooksMetadata(data));

    register("admin_propose_book_curation", {
        write: true,
        inputSchema: adminProposeBookCurationInputSchema,
        annotations: { idempotentHint: false, destructiveHint: false },
        description: [
            "Admin only. Stage proposals for admin review in the Book Curation inbox; never merges books or authors directly.",
            "Supports kind='book_merge' (duplicate editions of one Work) and kind='author_merge' (duplicate/variant author names).",
            "Skips already pending or dismissed proposals.",
        ].join(" "),
    }, (data) => {
        const result = AdminBookCurationRepository.proposeBookCuration(data);
        return {
            ...result,
            reviewUrl: new URL("/admin/book-curation", clientEnv.VITE_BASE_URL).href,
        };
    });

    if (scopes.has(MCP_READ_SCOPE) && scopes.has(MCP_WRITE_SCOPE)) {
        server.registerPrompt("curate_books", {
            title: "Curate book catalog",
            description: "Inspect MyLists catalog books via SQL, directly fix genres and synopses, and stage duplicate book and author merges for admin review.",
            argsSchema: {
                focus: z.string().trim().max(200).optional().describe("Optional focus (e.g. 'genres', 'synopses', 'authors', 'merges', or an author/title)."),
            },
        }, ({ focus }) => ({
            messages: [{
                role: "user",
                content: {
                    type: "text",
                    text: [
                        "Curate the MyLists book catalog using admin_query_books, admin_update_books, and admin_propose_book_curation.",
                        focus
                            ? `Focus: ${focus}`
                            : "Start by calling admin_query_books(action='schema'), then inspect books missing genres (LEFT JOIN books_genre) or synopses, potential duplicate works/authors, and pending/dismissed suggestions.",
                        "",
                        "1. Direct updates (trusted — apply directly via admin_update_books):",
                        "   - Genres: assign up to 4 relevant genres from the exact allowed genre list for books missing genres.",
                        "   - Synopsis: clean synopses that contain review blurbs (\"New York Times bestseller\", critic quotes, award hype, publisher marketing fluff, or broken HTML/whitespace), keeping a clean neutral plot summary; if synopsis is empty/null, write a concise neutral summary when you know the book well.",
                        "",
                        "2. Staged proposals (admin reviews in UI — submit via admin_propose_book_curation):",
                        "   - book_merge: group duplicate editions/translations of the same literary Work into one clean canonical targetBookId (prefer original/English title without edition clutter, tie-break by highest users_count). Never merge different books in a series, box sets/omnibuses with single volumes, companions, or graphic novel adaptations.",
                        "   - author_merge: merge duplicate/variant/transliterated author names (e.g. \"Herbert, Frank\", \"F. Dostoevsky\", \"Fiodor Dostoïevski\") into one clean canonical targetName. Always check the authors' book titles first so distinct people with similar names are never merged. Omit reason for obvious accent, casing, spacing, punctuation, or honorific differences; only include a brief reason when the link isn't obvious from the names alone (e.g. initials like \"D. C. ...\" vs full name, pen names, or differing transliterations).",
                        "",
                        "3. Hygiene:",
                        "   - Query book_curation_suggestion to avoid re-proposing pending or dismissed items.",
                        "   - Finish with a short summary of books updated (genres/synopses), proposals staged by kind, and the reviewUrl.",
                    ].join("\n"),
                },
            }],
        }));
    }
};
