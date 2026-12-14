import * as z from "zod";
import {mediaTabSearchSchema} from "@/lib/schemas/search.schema";
import {coercedBooleanFieldSchema, optionalTrimmedSearchFieldSchema, paginationSchema} from "@/lib/schemas/common.schema";


export type TasteMatchesSearch = z.infer<typeof tasteMatchesSearchSchema>;


export const tasteMatchesSearchSchema = paginationSchema.extend({
    search: optionalTrimmedSearchFieldSchema,
    activeTab: mediaTabSearchSchema.shape.activeTab,
    sorting: z.enum(["match", "overlap"]).optional().default("match").catch("match"),
    hideFollowed: coercedBooleanFieldSchema.optional().default(false).catch(false),
});
