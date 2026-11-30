import * as z from "zod";
import {MAX_IMPORT_FILE_SIZE} from "@/lib/utils/constants";
import {coercedPositiveIntFieldSchema, paginationSchema} from "@/lib/schemas/common.schema";


export type ImportSearch = z.infer<typeof importSearchSchema>;
export type ImportUploadFormValues = z.input<typeof importUploadSchema>;


const acceptedJsonMimeTypes = new Set([
    "",
    "text/plain",
    "application/json",
]);


export const importUploadSchema = z.object({
    file: z.instanceof(File)
        .refine((file) => file.size > 0, "The JSON file is empty.")
        .refine((file) => file.size <= MAX_IMPORT_FILE_SIZE, `The JSON file must be ${MAX_IMPORT_FILE_SIZE / 1048576} MB or smaller.`)
        .refine((file) => file.name.toLowerCase().endsWith(".json"), "The import file must use the .json extension.")
        .refine((file) => acceptedJsonMimeTypes.has(file.type.split(";", 1)[0].trim().toLowerCase()), "The import file must be a JSON file."),
});


export const importJobIdSchema = z.object({
    jobId: coercedPositiveIntFieldSchema,
});


export const importJobIssuesSchema = paginationSchema.extend({
    jobId: coercedPositiveIntFieldSchema,
});


export const importSearchSchema = paginationSchema.extend({
    jobId: coercedPositiveIntFieldSchema.optional(),
});
