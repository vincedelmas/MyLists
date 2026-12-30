import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {MAX_IMAGE_BYTES, MAX_MEDIA_FILTER_VALUES, MAX_PAGINATION_PAGE, MEDIA_FILTER_NAME_MAX_LENGTH} from "@/shared/utils/constants";


export type SimpleSearch = z.infer<typeof simpleSearchSchema>;
export type MediaCoverUpdate = z.infer<typeof mediaCoverUpdateSchema>;


export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 15;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const HTTP_URL_PROTOCOL = /^https?$/;
export const YEAR_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const SHARED_LINK_TOKEN_REGEX = /^[A-Za-z0-9_-]{24,64}$/;

const validMediaTypes = new Set<string>(Object.values(MediaType));
export const isMediaType = (value: unknown): value is MediaType => typeof value === "string" && validMediaTypes.has(value);


export const parseRouteParams = <T extends z.ZodType>(schema: T) => ({
    parse: (params: Record<string, string>): z.infer<T> | false => {
        const result = schema.safeParse(params);
        return result.success ? result.data : false;
    },
});


export const parseIntParam = <TKey extends string>(key: TKey) => ({
    parse: (params: Record<string, string>): Record<TKey, number> | false => {
        const value = Number(params[key]);
        return Number.isInteger(value) && value > 0 ? { [key]: value } as Record<TKey, number> : false;
    },
});


export const searchValidator = <TOut extends Record<string, unknown>, TIn = Partial<TOut>>(
    parse: (raw: Record<string, unknown>) => TOut,
) => {
    return {
        types: undefined as unknown as { input: TIn; output: TOut },
        parse: (input: unknown): TOut => {
            const parsed = parse(input && typeof input === "object" ? input as Record<string, unknown> : {});
            return Object.fromEntries(Object.entries(parsed).filter(([, value]) => value !== undefined)) as TOut;
        },
    };
}


export const activeTabSearch = <const T extends readonly string[]>(values: T, fallback: T[number]) => {
    return searchValidator<{ activeTab: T[number] }>((search) => ({
        activeTab: typeof search.activeTab === "string" && values.includes(search.activeTab)
            ? search.activeTab as T[number]
            : fallback,
    }));
}


export const usernameSchema = z.string()
    .trim()
    .min(1, "Username is required.")
    .min(USERNAME_MIN_LENGTH, `The username is too short (${USERNAME_MIN_LENGTH} min).`)
    .max(USERNAME_MAX_LENGTH, `The username is too long (${USERNAME_MAX_LENGTH} max).`)
    .regex(/^[a-zA-Z0-9_-]+$/, "Use only letters, numbers, underscores, and hyphens.");


export const usernameParamSchema = z.object({ username: z.string() });
export const mediaTypeSchema = z.object({ mediaType: z.enum(MediaType) });
export const tokenSchema = z.object({ token: z.string().min(1) });
export const coercedPositiveIntFieldSchema = z.coerce.number().int().positive();
export const strictIdSchema = z.strictObject({ id: coercedPositiveIntFieldSchema });
export const querySchema = z.object({ query: z.string().trim().min(1).max(200) });
export const coercedBooleanFieldSchema = z.preprocess(v => (v === "true" ? true : v === "false" ? false : v), z.boolean());
export const mediaFilterNamesSchema = z.array(z.string().trim().min(1).max(MEDIA_FILTER_NAME_MAX_LENGTH)).max(MAX_MEDIA_FILTER_VALUES);


export const simpleSearchSchema = z.object({
    mediaType: z.enum(MediaType).optional().catch(undefined),
    search: z.string().trim().max(200).optional().catch(undefined),
    perPage: coercedPositiveIntFieldSchema.max(50).optional().catch(undefined),
    page: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).optional().catch(undefined),
});


export const mediaTypeApiIdSchema = z.object({
    apiId: z.coerce.string(),
    mediaType: z.enum(MediaType),
});


export const mediaTypeMediaIdSchema = z.object({
    mediaType: z.enum(MediaType),
    mediaId: coercedPositiveIntFieldSchema,
});


export const mediaCoverUpdateSchema = mediaTypeMediaIdSchema.extend({
    remove: coercedBooleanFieldSchema.default(false),
    imageUrl: z.url({ protocol: HTTP_URL_PROTOCOL }).trim().optional(),
    imageFile: z.file().min(1, "Choose a non-empty image.").max(MAX_IMAGE_BYTES, "Image must be 10MB or smaller.").optional(),
}).superRefine((data, ctx) => {
    const addFieldIssues = (message: string) => {
        ctx.addIssue({ code: "custom", message, path: ["imageUrl"] });
        ctx.addIssue({ code: "custom", message, path: ["imageFile"] });
    };

    if (data.remove && (data.imageUrl || data.imageFile)) addFieldIssues("Please, choose only one cover option.");
    if (!data.remove && !data.imageUrl && !data.imageFile) addFieldIssues("Provide an image link or upload a file.");
    if (!data.remove && data.imageUrl && data.imageFile) addFieldIssues("Please, choose only one cover option.");
});
