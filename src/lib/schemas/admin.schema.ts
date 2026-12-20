import * as z from "zod";
import {PrivacyType, RoleType} from "@/lib/utils/enums";
import {YEAR_RECAP_FIRST_YEAR, yearRecapReleaseModes} from "@/lib/types/year-recap.types";
import {
    coercedPageFieldSchema,
    mediaCoverUpdateBaseSchema,
    mediaTypeFieldSchema,
    positiveIntFieldSchema,
    searchTypeSchema,
    simpleSearchSchema,
    withCoverUpdateValidation,
} from "@/lib/schemas/common.schema";


export type AdminMergeBooks = z.infer<typeof adminMergeBooksSchema>;
export type AdminListsSearch = z.infer<typeof adminListsSearchSchema>;
export type AdminMergeAuthors = z.infer<typeof adminMergeAuthorsSchema>;
export type AdminUpdatePayload = z.infer<typeof adminUpdatePayloadSchema>;
export type AdminMissingCoversSearch = z.infer<typeof adminMissingCoversSchema>;
export type AdminUpdateMediaCover = z.infer<typeof adminUpdateMediaCoverSchema>;
export type AdminBookCurationSearch = z.infer<typeof adminBookCurationSearchSchema>;
export type AdminMediaRefreshStatsParams = Partial<z.infer<typeof adminRefreshSchema>>;
export type AdminApiMonitoringParams = Partial<z.infer<typeof adminApiMonitoringSchema>>;


const adminRefreshRangeSchema = z.enum(["30d", "90d", "1y", "all"]);


const refineDistinctMerge = <T>(
    target: T,
    sources: readonly T[],
    path: string,
    selfMessage: string,
    duplicateMessage: string,
    ctx: z.RefinementCtx,
) => {
    if (sources.includes(target)) {
        ctx.addIssue({ code: "custom", path: [path], message: selfMessage });
    }
    if (new Set(sources).size !== sources.length) {
        ctx.addIssue({ code: "custom", path: [path], message: duplicateMessage });
    }
};


export const adminBookCurationSearchSchema = simpleSearchSchema.extend({
    view: z.enum(["book-merges", "author-merges", "edits", "catalog"]).default("book-merges").catch("book-merges"),
});

export const adminBookCurationSuggestionIdSchema = z.object({
    suggestionId: positiveIntFieldSchema,
});

export const adminListsSearchSchema = searchTypeSchema.extend({
    listType: z.enum(["collections", "dynamic"]).default("collections").catch("collections"),
});

export const adminMissingCoversSchema = simpleSearchSchema.extend({
    mediaType: mediaTypeFieldSchema.optional().catch(undefined),
});

export const adminUpdateMediaCoverSchema = withCoverUpdateValidation(
    mediaCoverUpdateBaseSchema,
    "Provide an image link or upload a file.",
);

export const adminMergeBooksSchema = z.object({
    targetBookId: positiveIntFieldSchema,
    sourceBookIds: z.array(positiveIntFieldSchema).min(1, "Select at least one duplicate book to merge."),
}).superRefine((data, ctx) => refineDistinctMerge(
    data.targetBookId,
    data.sourceBookIds,
    "sourceBookIds",
    "Target book cannot also be a source book.",
    "Duplicate source books selected.",
    ctx,
));

export const adminMergeAuthorsSchema = z.object({
    targetName: z.string().trim().min(1, "Enter a canonical author name.").max(200),
    sourceNames: z.array(z.string().min(1).max(200)).min(1, "Select at least one duplicate author to merge."),
}).superRefine((data, ctx) => refineDistinctMerge(
    data.targetName,
    data.sourceNames,
    "sourceNames",
    "Target author cannot also be in the merged variants.",
    "Duplicate source authors selected.",
    ctx,
));


const adminUpdatePayloadSchema = z.object({
    role: z.enum(RoleType).optional(),
    deleteUser: z.boolean().optional(),
    emailVerified: z.boolean().optional(),
    showOnboarding: z.boolean().optional(),
    privacy: z.enum(PrivacyType).optional(),
    showUpdateModal: z.boolean().optional(),
});

export const adminPostUpdateUserSchema = z.object({
    userId: positiveIntFieldSchema.optional(),
    payload: adminUpdatePayloadSchema,
});

export const adminUpdateYearRecapReleaseSchema = z.object({
    mode: z.enum(yearRecapReleaseModes),
    year: z.number().int().min(YEAR_RECAP_FIRST_YEAR),
});

export const adminTriggerTaskSchema = z.object({
    taskName: z.string(),
    input: z.record(z.string(), z.unknown()),
});

export const adminDeleteArchivedTaskSchema = z.object({
    taskId: z.string().optional(),
});

export const adminRefreshSchema = z.object({
    recentPage: coercedPageFieldSchema.default(1).catch(1),
    topRange: adminRefreshRangeSchema.default("all").catch("all"),
    dailyRange: adminRefreshRangeSchema.default("30d").catch("30d"),
});

export const adminApiMonitoringSchema = z.object({
    range: z.enum(["24h", "7d", "30d", "90d", "all"]).default("30d").catch("30d"),
    dailyRange: z.enum(["7d", "30d", "90d", "all"]).default("30d").catch("30d"),
});
