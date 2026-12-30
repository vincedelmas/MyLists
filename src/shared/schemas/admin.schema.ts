import * as z from "zod";
import {ImportJobStatus, PrivacyType, RoleType} from "@/shared/utils/enums";
import {MAX_PAGINATION_PAGE} from "@/shared/utils/constants";
import {YEAR_RECAP_FIRST_YEAR, yearRecapReleaseModes} from "@/shared/types/year-recap.types";
import {coercedPositiveIntFieldSchema, simpleSearchSchema} from "@/shared/schemas/common.schema";


export type SearchType = z.infer<typeof adminSearchSchema>;
export type AdminListsSearch = SearchType;
export type AdminImportsSearch = SearchType;
export type AdminBookCurationSearch = SearchType;
export type AdminMergeBooks = z.infer<typeof adminMergeBooksSchema>;
export type AdminMergeAuthors = z.infer<typeof adminMergeAuthorsSchema>;
export type AdminUpdatePayload = z.infer<typeof adminPostUpdateUserSchema>["payload"];
export type AdminStatsRange = z.infer<typeof adminStatsRangeSchema>;


const ADMIN_STATS_RANGE_VALUES = ["24h", "7d", "30d", "90d", "1y", "all"] as const;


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


export const adminSearchSchema = simpleSearchSchema.extend({
    sortDesc: z.boolean().optional().catch(true),
    sorting: z.string().optional().catch(undefined),
    total: coercedPositiveIntFieldSchema.optional().catch(undefined),
    status: z.enum(ImportJobStatus).optional().catch(undefined),
    listType: z.enum(["collections", "dynamic"]).optional().catch(undefined),
    view: z.enum(["book-merges", "author-merges", "edits", "catalog"]).optional().catch(undefined),
});

export const adminMergeBooksSchema = z.object({
    targetBookId: z.number().int().positive(),
    sourceBookIds: z.array(z.number().int().positive()).min(1, "Select at least one duplicate book to merge."),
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

export const adminPostUpdateUserSchema = z.object({
    userId: z.number().int().positive().optional(),
    payload: z.object({
        role: z.enum(RoleType).optional(),
        deleteUser: z.boolean().optional(),
        emailVerified: z.boolean().optional(),
        showOnboarding: z.boolean().optional(),
        privacy: z.enum(PrivacyType).optional(),
        showUpdateModal: z.boolean().optional(),
    }),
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

export const adminStatsRangeSchema = z.object({
    recentPage: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).optional().catch(undefined),
    range: z.enum(ADMIN_STATS_RANGE_VALUES).optional().catch(undefined),
    topRange: z.enum(ADMIN_STATS_RANGE_VALUES).optional().catch(undefined),
    dailyRange: z.enum(ADMIN_STATS_RANGE_VALUES).optional().catch(undefined),
});
