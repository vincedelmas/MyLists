import * as z from "zod";
import {Status} from "@/lib/utils/enums";


type MediaFilterSchema = z.core.SomeType & { optional(): z.core.SomeType };
export type MediaFilterSchemas = Readonly<Record<string, MediaFilterArraySchema>>;
export type MediaFilterArraySchema = z.core.$ZodArray<z.core.$ZodType<string>> & { readonly element: z.core.SomeType };


export const MAX_MEDIA_FILTER_VALUES = 20;


export const mediaFilterNamesSchema = z.array(z.string().trim().min(1).max(100)).max(MAX_MEDIA_FILTER_VALUES);


export const mediaRatingFilterSchema = z.number().min(0).max(10);


export const commonMediaFilters = {
    search: z.string(),
    comment: z.boolean(),
    favorite: z.boolean(),
    status: z.enum(Status),
    tags: mediaFilterNamesSchema,
    genres: mediaFilterNamesSchema,
    minRating: z.coerce.number().pipe(mediaRatingFilterSchema),
};


export const createMediaFiltersSchema = <const TSchemas extends Readonly<Record<string, MediaFilterSchema>>>(schemas: TSchemas) => {
    const shape = Object.fromEntries(
        Object.entries(schemas).map(([key, schema]) => [key, schema.optional()]),
    ) as unknown as {
        [Key in keyof TSchemas]: z.ZodOptional<TSchemas[Key]>;
    };

    return z.strictObject(shape);
};
