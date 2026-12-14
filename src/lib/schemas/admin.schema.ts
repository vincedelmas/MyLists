import * as z from "zod";
import {MediaType, PrivacyType, RoleType} from "@/lib/utils/enums";
import {YEAR_RECAP_FIRST_YEAR, yearRecapReleaseModes} from "@/lib/types/year-recap.types";
import {
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    imageFileSchema,
    imageUrlSchema,
    positiveIntFieldSchema,
    searchTypeSchema,
    simpleSearchSchema
} from "@/lib/schemas/common.schema";


export type AdminMergeBooks = z.infer<typeof adminMergeBooksSchema>;
export type AdminListsSearch = z.infer<typeof adminListsSearchSchema>;
export type AdminMergeAuthors = z.infer<typeof adminMergeAuthorsSchema>;
export type AdminUpdatePayload = z.infer<typeof adminUpdatePayloadSchema>;
export type AdminMissingCoversSearch = z.infer<typeof adminMissingCoversSchema>;
export type AdminUpdateMediaCover = z.infer<typeof adminUpdateMediaCoverSchema>;
export type AdminBookCurationSearch = z.infer<typeof adminBookCurationSearchSchema>;
export type AdminUpdateMediaCoverInput = z.input<typeof adminUpdateMediaCoverSchema>;


export const adminBookCurationSearchSchema = simpleSearchSchema.extend({
    view: z.enum(["book-merges", "author-merges", "edits", "catalog"]).catch("book-merges"),
});


export const adminBookCurationSuggestionIdSchema = z.object({
    suggestionId: positiveIntFieldSchema,
});


export const adminListsSearchSchema = searchTypeSchema.extend({
    listType: z.enum(["collections", "dynamic"]).optional().default("collections").catch("collections"),
});


export const adminMissingCoversSchema = simpleSearchSchema.extend({
    mediaType: z.enum(MediaType).optional().catch(undefined),
});


export const adminUpdateMediaCoverSchema = z.object({
    mediaType: z.enum(MediaType),
    imageUrl: imageUrlSchema.optional(),
    imageFile: imageFileSchema.optional(),
    mediaId: coercedPositiveIntFieldSchema,
}).superRefine((data, ctx) => {
    const addFieldIssues = (message: string) => {
        ctx.addIssue({ code: "custom", message, path: ["imageUrl"] });
        ctx.addIssue({ code: "custom", message, path: ["imageFile"] });
    };

    if (!data.imageUrl && !data.imageFile) {
        addFieldIssues("Provide an image link or upload a file.");
    }
    if (data.imageUrl && data.imageFile) {
        addFieldIssues("Please, choose only one cover option.");
    }
});


export const adminMergeBooksSchema = z.object({
    targetBookId: positiveIntFieldSchema,
    sourceBookIds: z.array(positiveIntFieldSchema).min(1, "Select at least one duplicate book to merge."),
}).superRefine((data, ctx) => {
    if (data.sourceBookIds.includes(data.targetBookId)) {
        ctx.addIssue({
            code: "custom",
            path: ["sourceBookIds"],
            message: "Target book cannot also be a source book.",
        });
    }
    if (new Set(data.sourceBookIds).size !== data.sourceBookIds.length) {
        ctx.addIssue({
            code: "custom",
            path: ["sourceBookIds"],
            message: "Duplicate source books selected.",
        });
    }
});


export const adminMergeAuthorsSchema = z.object({
    targetName: z.string().trim().min(1, "Enter a canonical author name.").max(200),
    sourceNames: z.array(z.string().min(1).max(200)).min(1, "Select at least one duplicate author to merge."),
}).superRefine((data, ctx) => {
    if (data.sourceNames.includes(data.targetName)) {
        ctx.addIssue({
            code: "custom",
            path: ["sourceNames"],
            message: "Target author cannot also be in the merged variants.",
        });
    }
    if (new Set(data.sourceNames).size !== data.sourceNames.length) {
        ctx.addIssue({
            code: "custom",
            path: ["sourceNames"],
            message: "Duplicate source authors selected.",
        });
    }
});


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
    input: z.record(z.any(), z.any()),
});

export const adminDeleteArchivedTaskSchema = z.object({
    taskId: z.string().optional(),
});

export const adminRefreshSchema = z.object({
    recentPage: coercedPageFieldSchema.optional().default(1).catch(1),
    topRange: z.enum(["30d", "90d", "1y", "all"]).optional().default("all").catch("all"),
    dailyRange: z.enum(["30d", "90d", "1y", "all"]).optional().default("30d").catch("30d"),
});

export const adminApiMonitoringSchema = z.object({
    range: z.enum(["24h", "7d", "30d", "90d", "all"]).optional().default("30d").catch("30d"),
    dailyRange: z.enum(["7d", "30d", "90d", "all"]).optional().default("30d").catch("30d"),
});
