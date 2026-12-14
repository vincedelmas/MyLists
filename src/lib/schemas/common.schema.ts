import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {MAX_IMAGE_BYTES, MAX_MEDIA_FILTER_VALUES, MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";


export type SearchType = z.infer<typeof searchTypeSchema>;
export type SimpleSearch = z.infer<typeof simpleSearchSchema>;
export type HallOfFameSearch = z.infer<typeof hallOfFameSearchSchema>;
export type HallOfFameSortKey = (typeof HALL_OF_FAME_SORT_KEYS)[number];


export const HALL_OF_FAME_SORT_KEYS = [
    "normalized",
    "profile",
    "achievements",
    "rare",
    "ultra",
    ...Object.values(MediaType),
] as const;


export const parseRouteParams = <T extends z.ZodType>(schema: T) => ({
    parse: (params: Record<string, string>): z.infer<T> | false => {
        const result = schema.safeParse(params);
        return result.success ? result.data : false;
    },
});


export const USERNAME_MIN_LENGTH = 3;

export const USERNAME_MAX_LENGTH = 15;

export const imageUrlSchema = z.url({ protocol: /^https?$/ }).trim();

export const imageFileSchema = z.file()
    .min(1, "Choose a non-empty image.")
    .max(MAX_IMAGE_BYTES, "Image must be 10MB or smaller.");


export const usernameSchema = z.string()
    .trim()
    .min(1, "Username is required.")
    .min(USERNAME_MIN_LENGTH, `The username is too short (${USERNAME_MIN_LENGTH} min).`)
    .max(USERNAME_MAX_LENGTH, `The username is too long (${USERNAME_MAX_LENGTH} max).`)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use only letters, numbers, underscores, and hyphens.");


export const usernameFieldSchema = z.string();
export const mediaTypeFieldSchema = z.enum(MediaType);
export const positiveIntFieldSchema = z.number().int().positive();
export const coercedPositiveIntFieldSchema = z.coerce.number().int().positive();
export const coercedPageFieldSchema = coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE);
export const optionalSearchFieldSchema = z.string().optional().catch(undefined);
export const optionalTrimmedSearchFieldSchema = z.string().trim().optional().catch(undefined);
export const coercedBooleanFieldSchema = z.preprocess(v => (v === "true" ? true : v === "false" ? false : v), z.boolean());
export const optionalCoercedBooleanFieldSchema = coercedBooleanFieldSchema.optional().catch(undefined);
export const mediaFilterNamesSchema = z.array(z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH)).max(MAX_MEDIA_FILTER_VALUES);

export const mediaTypeApiIdSchema = z.object({
    apiId: z.string(),
    mediaType: mediaTypeFieldSchema,
})

export const mediaTypeMediaIdSchema = z.object({
    mediaType: mediaTypeFieldSchema,
    mediaId: coercedPositiveIntFieldSchema,
})

export const mediaTypeUsernameSchema = z.object({
    mediaType: mediaTypeFieldSchema,
    username: z.string().min(1),
})

export const paginationSchema = z.object({
    page: coercedPageFieldSchema.optional().catch(undefined),
    perPage: coercedPositiveIntFieldSchema.max(50).optional().catch(undefined),
});

export const simpleSearchSchema = paginationSchema.extend({
    search: optionalTrimmedSearchFieldSchema,
});

export const hallOfFameSearchSchema = simpleSearchSchema.extend({
    sorting: z.enum(HALL_OF_FAME_SORT_KEYS).optional().catch(undefined),
});

export const simpleSearchUsernameSchema = simpleSearchSchema.extend({
    username: usernameFieldSchema,
});

export const searchTypeSchema = paginationSchema.extend({
    search: optionalSearchFieldSchema,
    sortDesc: z.boolean().optional().catch(true),
    sorting: z.string().optional().catch(undefined),
    total: coercedPositiveIntFieldSchema.optional().catch(undefined),
});

export const notificationSchema = z.object({
    type: z.enum(["media", "social"]),
})

export const notificationIdSchema = z.object({
    notificationId: coercedPositiveIntFieldSchema,
})

export const baseUsernameSchema = z.looseObject({
    username: usernameFieldSchema,
});
