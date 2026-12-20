import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {MAX_IMAGE_BYTES, MAX_MEDIA_FILTER_VALUES, MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";


export type SearchType = z.infer<typeof searchTypeSchema>;
export type SimpleSearch = z.infer<typeof simpleSearchSchema>;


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

export const emailFieldSchema = z.string().min(1, "Email is required.").pipe(z.email());

export const passwordFieldSchema = z.string()
    .min(1, "Password is required.")
    .min(8, "The password is too short (8 min).")
    .max(128, "The password is too long (128 max).");

export const usernameSchema = z.string()
    .trim()
    .min(1, "Username is required.")
    .min(USERNAME_MIN_LENGTH, `The username is too short (${USERNAME_MIN_LENGTH} min).`)
    .max(USERNAME_MAX_LENGTH, `The username is too long (${USERNAME_MAX_LENGTH} max).`)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use only letters, numbers, underscores, and hyphens.");


export const usernameFieldSchema = z.string();
export const strictUsernameSchema = z.strictObject({ username: usernameFieldSchema });
export const baseUsernameSchema = z.looseObject({ username: usernameFieldSchema });

export const mediaTypeFieldSchema = z.enum(MediaType);
export const positiveIntFieldSchema = z.number().int().positive();
export const strictIdSchema = z.strictObject({ id: positiveIntFieldSchema });
export const coercedPositiveIntFieldSchema = z.coerce.number().int().positive();
export const coercedPageFieldSchema = coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE);
export const optionalSearchFieldSchema = z.string().optional().catch(undefined);
export const optionalTrimmedSearchFieldSchema = z.string().trim().optional().catch(undefined);
export const coercedBooleanFieldSchema = z.preprocess(v => (v === "true" ? true : v === "false" ? false : v), z.boolean());
export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM format.");
export const mediaFilterNamesSchema = z.array(z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH)).max(MAX_MEDIA_FILTER_VALUES);


export const createActiveTabSearchSchema = <TValue extends string>(tabSchema: z.ZodType<TValue, TValue>, fallback: NoInfer<TValue>) => z.object({
    activeTab: tabSchema.default(() => fallback).catch(() => fallback),
});

export const profileSearchSchema = createActiveTabSearchSchema(
    z.union([z.literal("overview"), mediaTypeFieldSchema]),
    "overview",
);

export const mediaTabSearchSchema = createActiveTabSearchSchema(
    z.union([z.literal("all"), mediaTypeFieldSchema]),
    "all",
);


export const mediaTypeApiIdSchema = z.object({
    apiId: z.string(),
    mediaType: mediaTypeFieldSchema,
});

export const mediaTypeMediaIdSchema = z.object({
    mediaType: mediaTypeFieldSchema,
    mediaId: coercedPositiveIntFieldSchema,
});

export const mediaTypeUsernameSchema = z.object({
    mediaType: mediaTypeFieldSchema,
    username: z.string().min(1),
});

export const paginationSchema = z.object({
    page: coercedPageFieldSchema.optional().catch(undefined),
    perPage: coercedPositiveIntFieldSchema.max(50).optional().catch(undefined),
});

export const simpleSearchSchema = paginationSchema.extend({
    search: optionalTrimmedSearchFieldSchema,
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


const refineCoverUpdate = (
    data: { imageUrl?: string; imageFile?: File; remove?: boolean },
    ctx: z.RefinementCtx,
    missingMessage: string,
) => {
    const addFieldIssues = (message: string) => {
        ctx.addIssue({ code: "custom", message, path: ["imageUrl"] });
        ctx.addIssue({ code: "custom", message, path: ["imageFile"] });
    };

    if (data.remove && (data.imageUrl || data.imageFile)) {
        addFieldIssues(missingMessage);
    }
    if (!data.remove && !data.imageUrl && !data.imageFile) {
        addFieldIssues(missingMessage);
    }
    if (!data.remove && data.imageUrl && data.imageFile) {
        addFieldIssues("Please, choose only one cover option.");
    }
};

export const mediaCoverUpdateBaseSchema = mediaTypeMediaIdSchema.extend({
    imageUrl: imageUrlSchema.optional(),
    imageFile: imageFileSchema.optional(),
});

export const withCoverUpdateValidation = <TSchema extends z.ZodType<{ imageUrl?: string; imageFile?: File; remove?: boolean }>>(
    schema: TSchema,
    missingMessage: string,
) => schema.superRefine((data, ctx) => refineCoverUpdate(data, ctx, missingMessage));
