import * as z from "zod";
import {MediaType, TagAction} from "@/lib/utils/enums";
import {bookGenresSchema} from "@/lib/schemas/books.schema";
import {navbarSearchSchema} from "@/lib/schemas/search.schema";
import {withMediaRangeRefinements} from "@/lib/schemas/media-filters.schema";
import {mediaListArgsBaseSchema} from "@/lib/schemas/media-lists.schema";
import {adminMergeAuthorsSchema, adminMergeBooksSchema} from "@/lib/schemas/admin.schema";
import {MAX_QUERY_SQL_LENGTH, QUERY_LIMITS} from "@/lib/utils/mcp/query-limits";
import {editUserTagSchema, tvSeasonsQuerySchema} from "@/lib/schemas/user-media.schema";
import {mediaTypeFieldSchema, positiveIntFieldSchema} from "@/lib/schemas/common.schema";


export type AdminUpdateBooksInput = z.infer<typeof adminUpdateBooksInputSchema>;
export type AdminProposeBookCurationInput = z.infer<typeof adminProposeBookCurationInputSchema>;


export const tvSeasonsInputSchema = tvSeasonsQuerySchema.omit({ userId: true });


export const mediaListInputSchema = z.strictObject({
    mediaType: mediaTypeFieldSchema,
    args: withMediaRangeRefinements(mediaListArgsBaseSchema.omit({ hideCommon: true })),
});


export const gamePlatformsInputSchema = z.strictObject({
    mediaId: positiveIntFieldSchema,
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


const curationReasonSchema = z.string().trim().min(1).max(500);


const adminBookMetadataUpdateSchema = z.strictObject({
    bookId: positiveIntFieldSchema,
    synopsis: z.string().trim().max(10_000).nullish(),
    genres: bookGenresSchema.optional(),
}).refine(data => data.genres !== undefined || data.synopsis !== undefined, "Provide at least genres or synopsis to update.");


export const adminUpdateBooksInputSchema = z.strictObject({
    updates: z.array(adminBookMetadataUpdateSchema).min(1).max(100),
});


const bookMergeProposalSchema = adminMergeBooksSchema.safeExtend({
    kind: z.literal("book_merge"),
    reason: curationReasonSchema,
    sourceBookIds: adminMergeBooksSchema.shape.sourceBookIds.max(50),
}).strict();


const authorMergeProposalSchema = adminMergeAuthorsSchema.safeExtend({
    kind: z.literal("author_merge"),
    reason: curationReasonSchema.optional(),
    sourceNames: adminMergeAuthorsSchema.shape.sourceNames.max(50),
}).strict();


export const adminProposeBookCurationInputSchema = z.strictObject({
    proposals: z.array(z.discriminatedUnion("kind", [
        bookMergeProposalSchema,
        authorMergeProposalSchema,
    ])).min(1).max(100),
});
