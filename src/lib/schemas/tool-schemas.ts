import z from "zod";
import {TagAction} from "@/lib/utils/enums";
import {navbarSearchSchema} from "@/lib/schemas/search.schema";
import {mediaListSchema} from "@/lib/schemas/media-lists.schema";
import {editUserTagSchema} from "@/lib/schemas/user-media.schema";
import {positiveIntFieldSchema} from "@/lib/schemas/common.schema";
import {tvSeasonsQuerySchema} from "@/lib/schemas/tv-seasons.schema";
import {booksDefinition} from "@/lib/media-definitions/books/books.definition";
import {MAX_QUERY_SQL_LENGTH, QUERY_LIMITS} from "@/lib/utils/mcp/query-limits";


export type AdminUpdateBooksInput = z.infer<typeof adminUpdateBooksInputSchema>;
export type AdminProposeBookCurationInput = z.infer<typeof adminProposeBookCurationInputSchema>;


export const tvSeasonsInputSchema = tvSeasonsQuerySchema.omit({ userId: true });


export const mediaListInputSchema = mediaListSchema.omit({ username: true }).extend({
    args: mediaListSchema.shape.args.omit({ userId: true, currentUserId: true }).strict(),
});


export const mediaSearchInputSchema = navbarSearchSchema.safeExtend({
    apiProvider: navbarSearchSchema.shape.apiProvider.exclude(["USERS"]),
});


// Limit tag edits to one list entry, global rename/deletion remain website operations.
export const editMediaTagInputSchema = editUserTagSchema.safeExtend({
    mediaId: editUserTagSchema.shape.mediaId.unwrap(),
    action: z.enum([TagAction.ADD, TagAction.DELETE_ONE]),
    tag: editUserTagSchema.shape.tag.omit({ oldName: true }).strict(),
});


export const myListsQueryInputSchema = z.object({
    action: z.enum(["schema", "sql"]),
    maxRows: z.number().int().min(1).max(QUERY_LIMITS.maxRows).optional(),
    sql: z.string().trim().min(1).max(MAX_QUERY_SQL_LENGTH).optional(),
    parameters: z.record(
        z.string().max(100).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Parameter keys must be bare names such as minimum_rating."),
        z.union([z.string().max(20_000), z.number(), z.null()]),
    ).refine(parameters => Object.keys(parameters).length <= 100, "Provide at most 100 parameters.").optional(),
}).strict().superRefine((data, ctx) => {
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


const bookGenreSchema = z.enum(booksDefinition.genres);


const adminBookMetadataUpdateSchema = z.object({
    bookId: positiveIntFieldSchema,
    synopsis: z.string().trim().max(10_000).nullable().optional(),
    genres: z.array(bookGenreSchema).min(1).max(booksDefinition.maxGenres).optional(),
}).strict().refine(data => data.genres !== undefined || data.synopsis !== undefined, {
    message: "Provide at least genres or synopsis to update.",
});


export const adminUpdateBooksInputSchema = z.object({
    resetReviewed: z.boolean().optional(),
    updates: z.array(adminBookMetadataUpdateSchema).max(100).optional(),
    markReviewedBookIds: z.array(positiveIntFieldSchema).max(500).optional(),
}).strict().superRefine((data, ctx) => {
    const hasUpdates = (data.updates?.length ?? 0) > 0;
    const hasMark = (data.markReviewedBookIds?.length ?? 0) > 0;

    if (!hasUpdates && !hasMark && !data.resetReviewed) {
        ctx.addIssue({ code: "custom", message: "Provide updates, markReviewedBookIds, or resetReviewed=true." });
    }
    if (data.resetReviewed && (hasUpdates || hasMark)) {
        ctx.addIssue({ code: "custom", message: "Do not combine resetReviewed=true with updates or markReviewedBookIds." });
    }
});


const bookMergeProposalSchema = z.object({
    kind: z.literal("book_merge"),
    targetBookId: positiveIntFieldSchema,
    reason: z.string().trim().min(1).max(500),
    sourceBookIds: z.array(positiveIntFieldSchema).min(1).max(50),
}).strict().superRefine((data, ctx) => {
    if (data.sourceBookIds.includes(data.targetBookId)) {
        ctx.addIssue({ code: "custom", path: ["sourceBookIds"], message: "Target book cannot also be a source book." });
    }
    if (new Set(data.sourceBookIds).size !== data.sourceBookIds.length) {
        ctx.addIssue({ code: "custom", path: ["sourceBookIds"], message: "Duplicate source books selected." });
    }
});


const authorMergeProposalSchema = z.object({
    kind: z.literal("author_merge"),
    targetName: z.string().trim().min(1).max(200),
    reason: z.string().trim().min(1).max(500).optional(),
    sourceNames: z.array(z.string().min(1).max(200)).min(1).max(50),
}).strict().superRefine((data, ctx) => {
    if (data.sourceNames.includes(data.targetName)) {
        ctx.addIssue({ code: "custom", path: ["sourceNames"], message: "Target author cannot also be in sourceNames." });
    }
    if (new Set(data.sourceNames).size !== data.sourceNames.length) {
        ctx.addIssue({ code: "custom", path: ["sourceNames"], message: "Duplicate source authors selected." });
    }
});


const bookCoverProposalSchema = z.object({
    bookId: positiveIntFieldSchema,
    kind: z.literal("book_cover"),
    reason: z.string().trim().min(1).max(500).optional(),
    imageUrl: z.url().refine(value => /^https?:\/\//i.test(value), "Use an http(s) URL."),
}).strict();


export const adminProposeBookCurationInputSchema = z.object({
    markReviewedBookIds: z.array(positiveIntFieldSchema).max(500).optional(),
    proposals: z.array(z.discriminatedUnion("kind", [
        bookMergeProposalSchema,
        authorMergeProposalSchema,
        bookCoverProposalSchema,
    ])).min(1).max(100),
}).strict();
