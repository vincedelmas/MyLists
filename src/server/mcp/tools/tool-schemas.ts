import * as z from "zod";
import {MediaType, TagAction} from "@/shared/utils/enums";
import {createBookSchema} from "@/shared/schemas/books.schema";
import {navbarSearchSchema} from "@/shared/schemas/search.schema";
import {withMediaRangeRefinements} from "@/shared/schemas/media-filters.schema";
import {mediaListSchema} from "@/shared/schemas/media-lists.schema";
import {adminMergeAuthorsSchema, adminMergeBooksSchema} from "@/shared/schemas/admin.schema";
import {MAX_QUERY_SQL_LENGTH, QUERY_LIMITS} from "@/server/mcp/sql-query/query-limits";
import {editUserTagSchema, tvSeasonsQuerySchema} from "@/shared/schemas/user-media.schema";


export type AdminUpdateBooksInput = z.infer<typeof adminUpdateBooksInputSchema>;
export type AdminProposeBookCurationInput = z.infer<typeof adminProposeBookCurationInputSchema>;


const { hideCommon: _h, ...mcpMediaListArgsShape } = mediaListSchema.shape.args.shape;

export const tvSeasonsInputSchema = tvSeasonsQuerySchema.omit({ userId: true });

export const mediaListInputSchema = z.strictObject({
    mediaType: z.enum(MediaType),
    args: withMediaRangeRefinements(z.strictObject(mcpMediaListArgsShape)),
});

export const gamePlatformsInputSchema = z.strictObject({
    mediaId: z.number().int().positive(),
    mediaType: z.literal(MediaType.GAMES),
});

export const mediaSearchInputSchema = navbarSearchSchema.safeExtend({
    apiProvider: navbarSearchSchema.shape.apiProvider.exclude(["USERS"]),
});

// Limit tag edits to one list entry, global rename/deletion remain website operations.
export const editMediaTagInputSchema = editUserTagSchema.safeExtend({
    mediaId: editUserTagSchema.shape.mediaId.unwrap(),
    action: z.enum([TagAction.ADD, TagAction.DELETE_ONE]),
    tag: editUserTagSchema.shape.tag.omit({ oldName: true }),
});

export const myListsQueryInputSchema = z.strictObject({
    action: z.enum(["schema", "sql"]),
    maxRows: z.number().int().min(1).max(QUERY_LIMITS.maxRows).optional(),
    sql: z.string().trim().min(1).max(MAX_QUERY_SQL_LENGTH).optional(),
    parameters: z.record(
        z.string().max(100).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Parameter keys must be bare names such as minimum_rating."),
        z.union([z.string().max(20_000), z.number(), z.null()]),
    ).refine(parameters => Object.keys(parameters).length <= 100, "Provide at most 100 parameters.").optional(),
}).superRefine((data, ctx) => {
    if (data.action === "sql" && !data.sql) {
        ctx.addIssue({ code: "custom", path: ["sql"], message: "Provide a SELECT query for action=sql." });
    }

    if (data.action === "schema") {
        for (const field of ["sql", "parameters", "maxRows"] as const) {
            if (data[field] !== undefined) {
                ctx.addIssue({ code: "custom", path: [field], message: "SQL options require action=sql." });
            }
        }
    }
});

export const adminUpdateBooksInputSchema = z.strictObject({
    updates: z.array(z.strictObject({
        bookId: z.number().int().positive(),
        synopsis: z.string().trim().max(10_000).nullish(),
        genres: createBookSchema.shape.genres.optional(),
    }).refine(data => data.genres !== undefined || data.synopsis !== undefined, "Provide at least genres or synopsis to update."))
        .min(1).max(100),
});

export const adminProposeBookCurationInputSchema = z.strictObject({
    proposals: z.array(z.discriminatedUnion("kind", [
        adminMergeBooksSchema.safeExtend({
            kind: z.literal("book_merge"),
            reason: z.string().trim().min(1).max(500),
            sourceBookIds: adminMergeBooksSchema.shape.sourceBookIds.max(50),
        }).strict(),
        adminMergeAuthorsSchema.safeExtend({
            kind: z.literal("author_merge"),
            reason: z.string().trim().min(1).max(500).optional(),
            sourceNames: adminMergeAuthorsSchema.shape.sourceNames.max(50),
        }).strict(),
    ])).min(1).max(100),
});
