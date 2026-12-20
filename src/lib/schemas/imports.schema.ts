import * as z from "zod";
import {MAX_IMPORT_FILE_SIZE} from "@/lib/utils/constants";
import {ImportItemStatus, ImportJobStatus} from "@/lib/utils/enums";
import {
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    paginationSchema,
    simpleSearchSchema,
} from "@/lib/schemas/common.schema";


export type AdminImportsSearch = z.infer<typeof adminImportsSchema>;
export type ImportItemsFilter = (typeof importItemsFilterValues)[number];


const acceptedJsonMimeTypes = new Set(["", "text/plain", "application/json"]);
const importItemsFilterValues = [
    "issues",
    ImportItemStatus.COMPLETED,
    ImportItemStatus.EXISTING,
    ImportItemStatus.SKIPPED,
    ImportItemStatus.FAILED,
    "all",
] as const;


export const importUploadSchema = z.object({
    file: z.file()
        .min(1, "The JSON file is empty.")
        .max(MAX_IMPORT_FILE_SIZE, `The JSON file must be ${MAX_IMPORT_FILE_SIZE / 1048576} MB or smaller.`)
        .refine((file) => file.name.toLowerCase().endsWith(".json"), "The import file must use the .json extension.")
        .refine((file) => acceptedJsonMimeTypes.has(file.type.split(";", 1)[0].trim().toLowerCase()), "The import file must be a JSON file."),
});

export const importJobIdSchema = z.object({
    jobId: coercedPositiveIntFieldSchema,
});

export const importReportSearchSchema = simpleSearchSchema.extend({
    filter: z.enum(importItemsFilterValues).optional().catch(undefined),
});

export const importJobItemsSchema = paginationSchema.extend({
    jobId: coercedPositiveIntFieldSchema,
    search: z.string().trim().max(200).optional(),
    filter: z.enum(importItemsFilterValues).default("issues"),
});

export const searchImportCandidatesSchema = z.object({
    jobId: coercedPositiveIntFieldSchema,
    itemId: coercedPositiveIntFieldSchema,
    query: z.string().trim().min(1, "Enter a title to search.").max(200),
});

export const resolveImportItemSchema = z.object({
    resolvedMediaType: mediaTypeFieldSchema,
    jobId: coercedPositiveIntFieldSchema,
    itemId: coercedPositiveIntFieldSchema,
    externalApiId: z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().min(1)),
});

export const adminImportsSchema = simpleSearchSchema.extend({
    status: z.enum(ImportJobStatus).optional().catch(undefined),
});
