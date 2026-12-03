import z from "zod";
import dedent from "dedent";
import {clientEnv} from "@/env/client";
import {RoleType} from "@/lib/utils/enums";
import {QUERY_LIMITS} from "@/lib/utils/mcp/query-limits";
import type {ToolContext} from "@/lib/server/core/mcp/tool-context";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/lib/server/core/mcp/config";
import {BOOK_COVER_MIN_HEIGHT, BOOK_COVER_MIN_WIDTH} from "@/lib/utils/constants";
import {type ImageUrlValidationResult, validateImageUrl} from "@/lib/server/core/images/image-saver";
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
            "Admin only. Directly update trusted book metadata (genres and/or cleaned synopsis) and optionally mark books reviewed in book_curation_review.",
            "Only pass genres from the allowed book genre list returned by admin_query_books(action='schema').",
            "Include book IDs in markReviewedBookIds once metadata checks (genres and synopsis) for those books are complete; updating a book does not auto-mark it reviewed.",
            "Use resetReviewed=true alone to clear review markers before a full re-scan.",
        ].join(" "),
    }, (data) => AdminBookCurationRepository.updateBooksMetadata(data));

    register("admin_propose_book_curation", {
        write: true,
        inputSchema: adminProposeBookCurationInputSchema,
        annotations: { idempotentHint: false, destructiveHint: false },
        description: [
            "Admin only. Stage proposals for admin review in the Book Curation inbox; never merges books/authors or saves covers directly.",
            "Supports kind='book_merge' (duplicate editions of one Work), kind='author_merge' (duplicate/variant author names), and kind='book_cover' (verified cover imageUrl for books with image_cover='default.jpg').",
            `Automatically validates cover URLs (minimum ${BOOK_COVER_MIN_WIDTH}x${BOOK_COVER_MIN_HEIGHT}px, rejects placeholder images) and skips already pending or dismissed proposals.`,
            "Pass markReviewedBookIds only for books whose metadata checks (genres and synopsis) are complete.",
        ].join(" "),
    }, async (data) => {
        const coverValidationByIndex = new Map<number, ImageUrlValidationResult>();
        const uniqueUrls = [...new Set(
            data.proposals.flatMap(proposal => proposal.kind === "book_cover" ? [proposal.imageUrl] : []),
        )];

        if (uniqueUrls.length > 0) {
            const validationByUrl = new Map<string, ImageUrlValidationResult>();
            const concurrency = 5;
            let cursor = 0;

            await Promise.all(
                Array.from({ length: Math.min(concurrency, uniqueUrls.length) }, async () => {
                    while (cursor < uniqueUrls.length) {
                        const url = uniqueUrls[cursor++];
                        validationByUrl.set(url, await validateImageUrl(url, {
                            minWidth: BOOK_COVER_MIN_WIDTH,
                            minHeight: BOOK_COVER_MIN_HEIGHT,
                        }));
                    }
                }),
            );

            data.proposals.forEach((proposal, index) => {
                if (proposal.kind === "book_cover") {
                    const validation = validationByUrl.get(proposal.imageUrl);
                    if (validation) coverValidationByIndex.set(index, validation);
                }
            });
        }

        const result = AdminBookCurationRepository.proposeBookCuration(data, coverValidationByIndex);
        return {
            ...result,
            reviewUrl: new URL("/admin/book-curation", clientEnv.VITE_BASE_URL).href,
        };
    });

    if (scopes.has(MCP_READ_SCOPE) && scopes.has(MCP_WRITE_SCOPE)) {
        server.registerPrompt("curate_books", {
            title: "Curate book catalog",
            description: "Inspect MyLists catalog books via SQL, directly fix genres and synopses, and stage merges and missing covers for admin review.",
            argsSchema: {
                focus: z.string().trim().max(200).optional().describe("Optional focus (e.g. 'unreviewed', 'covers', 'authors', 'merges', or an author/title)."),
            },
        }, ({ focus }) => ({
            messages: [{
                role: "user",
                content: {
                    type: "text",
                    text: dedent`
                        Curate the MyLists book catalog using admin_query_books, admin_update_books, and admin_propose_book_curation.
                        ${focus ? `Focus: ${focus}` : "Start by calling admin_query_books(action='schema'), then inspect unreviewed books (LEFT JOIN book_curation_review) and check pending/dismissed suggestions."}

                        1. Direct updates (trusted — apply directly via admin_update_books):
                           - Genres: assign up to 4 relevant genres from the exact allowed genre list for books missing genres.
                           - Synopsis: clean synopses that contain review blurbs ("New York Times bestseller", critic quotes, award hype, publisher marketing fluff, or broken HTML/whitespace), keeping a clean neutral plot summary; if synopsis is empty/null, write a concise neutral summary when you know the book well.

                        2. Staged proposals (admin reviews in UI — submit via admin_propose_book_curation):
                           - book_merge: group duplicate editions/translations of the same literary Work into one clean canonical targetBookId (prefer original/English title without edition clutter, tie-break by highest users_count). Never merge different books in a series, box sets/omnibuses with single volumes, companions, or graphic novel adaptations.
                           - author_merge: merge duplicate/variant/transliterated author names (e.g. "Herbert, Frank", "F. Dostoevsky", "Fiodor Dostoïevski") into one clean canonical targetName. Always check the authors' book titles first so distinct people with similar names are never merged. Omit reason for obvious accent, casing, spacing, punctuation, or honorific differences; only include a brief reason when the link isn't obvious from the names alone (e.g. initials like "D. C. ..." vs full name, pen names, or differing transliterations).
                           - book_cover: for books with image_cover = 'default.jpg' (and no pending cover suggestion), find a clean, official high-resolution cover URL (at least ${BOOK_COVER_MIN_WIDTH}x${BOOK_COVER_MIN_HEIGHT}px, ideally >= 300px wide) matching the book's title, author, and language (prefer publisher sites, Amazon, Goodreads, or bookstore CDNs like Fnac/Babelio; avoid tiny Google Books zoom=1 thumbnails and Open Library unless no cleaner high-res cover exists). Pass direct image URLs (not redirect links or HTML pages) and never invent URLs from memory.

                        3. Checkpoints & hygiene:
                           - Query book_curation_suggestion to avoid re-proposing pending or dismissed items.
                           - Pass book IDs in markReviewedBookIds once you have finished metadata checks (genres and synopsis) for those books, even if covers or global merges are handled in separate passes.
                           - Finish with a short summary of books updated (genres/synopses), proposals staged by kind, and the reviewUrl.
                    `,
                },
            }],
        }));
    }
};
