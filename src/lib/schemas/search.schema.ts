import * as z from "zod";
import {AchievementCategory, ApiProviderType, MediaType} from "@/lib/utils/enums";
import {
    coercedPageFieldSchema,
    createActiveTabSearchSchema,
    optionalTrimmedSearchFieldSchema,
    positiveIntFieldSchema,
} from "@/lib/schemas/common.schema";


export type AdvancedSearchFilters = z.infer<typeof advancedSearchFiltersSchema>;
export type BookAdvancedSearchFilters = z.infer<typeof bookAdvancedSearchFiltersSchema>;
export type GameAdvancedSearchFilters = z.infer<typeof gameAdvancedSearchFiltersSchema>;
export type TmdbAdvancedSearchFilters = z.infer<typeof tmdbAdvancedSearchFiltersSchema>;

export const TREND_MEDIA_TYPES = [MediaType.SERIES, MediaType.MOVIES, MediaType.GAMES] as const;


const optionalTrimmed = <T extends z.ZodType>(schema: T, lowercase = false) => z.preprocess(
    (value) => typeof value === "string" ? (lowercase ? value.trim().toLowerCase() : value.trim()) || undefined : value,
    schema.optional(),
);

const optionalAdvancedTextSchema = optionalTrimmed(z.string().max(120));
const optionalBookLanguageSchema = optionalTrimmed(z.string().regex(/^[a-z]{2}$/, "Enter a two-letter language code."), true);
const optionalBookIsbnSchema = optionalTrimmed(
    z.string().max(32).refine(v => /^(?:\d{9}[\dX]|\d{13})$/i.test(v.replace(/[\s-]/g, "")), "Enter a valid ISBN-10 or ISBN-13."),
);
const optionalAdvancedYearSchema = z.number()
    .int("Enter a whole release year.")
    .min(1870, "Release years must be between 1870 and 2200.")
    .max(2200, "Release years must be between 1870 and 2200.")
    .optional();

const optionalQuerySchema = (label: string) =>
    z.string().trim().refine(q => q.length === 0 || q.length >= 2, `${label} titles must contain at least two characters.`);


const bookAdvancedSearchFiltersSchema = z.strictObject({
    isbn: optionalBookIsbnSchema,
    author: optionalAdvancedTextSchema,
    subject: optionalAdvancedTextSchema,
    language: optionalBookLanguageSchema,
    publisher: optionalAdvancedTextSchema,
    provider: z.literal(ApiProviderType.BOOKS),
    orderBy: z.enum(["relevance", "newest"]).optional(),
    printType: z.enum(["books", "magazines"]).optional(),
    availability: z.enum(["partial", "full", "free-ebooks", "paid-ebooks", "ebooks"]).optional(),
});

const gameAdvancedSearchFiltersSchema = z.strictObject({
    provider: z.literal(ApiProviderType.IGDB),
    releaseYearTo: optionalAdvancedYearSchema,
    releaseYearFrom: optionalAdvancedYearSchema,
    genreId: positiveIntFieldSchema.optional(),
    platformId: positiveIntFieldSchema.optional(),
    minimumRating: z.number().min(0).max(100).optional(),
});

const refineTmdbReleaseYear = <T extends z.ZodType<{ releaseYear?: number; mediaType?: MediaType }>>(schema: T) =>
    schema.refine(f => f.releaseYear === undefined || f.mediaType !== undefined, {
        path: ["mediaType"],
        error: "Choose Movies or TV shows to filter by year.",
    });

const tmdbAdvancedSearchFiltersBaseSchema = z.strictObject({
    releaseYear: optionalAdvancedYearSchema,
    provider: z.literal(ApiProviderType.TMDB),
    mediaType: z.enum([MediaType.MOVIES, MediaType.SERIES]).optional(),
});
const tmdbAdvancedSearchFiltersSchema = refineTmdbReleaseYear(tmdbAdvancedSearchFiltersBaseSchema);

const advancedSearchFiltersSchema = z.discriminatedUnion("provider", [
    tmdbAdvancedSearchFiltersSchema,
    bookAdvancedSearchFiltersSchema,
    gameAdvancedSearchFiltersSchema,
]);


const toUrlAdvancedFilters = <TProvider extends ApiProviderType, TShape extends z.ZodRawShape>(
    schema: z.ZodObject<{ provider: z.ZodLiteral<TProvider> } & TShape>,
) => z.object(
    Object.fromEntries(
        Object.entries(schema.shape).map(([k, field]) => [k, k === "provider" ? field : (field as z.ZodType).catch(undefined)]),
    ) as { [K in keyof TShape]: K extends "provider" ? TShape[K] : z.ZodCatch<TShape[K]> } & { provider: z.ZodLiteral<TProvider> },
);

const urlAdvancedSearchFiltersSchema = z.discriminatedUnion("provider", [
    toUrlAdvancedFilters(bookAdvancedSearchFiltersSchema),
    toUrlAdvancedFilters(gameAdvancedSearchFiltersSchema),
    refineTmdbReleaseYear(toUrlAdvancedFilters(tmdbAdvancedSearchFiltersBaseSchema)),
]);


const bookAdvancedSearchSchema = z.object({
    query: optionalQuerySchema("Book"),
    advancedFilters: bookAdvancedSearchFiltersSchema.optional(),
}).refine(
    ({ query, advancedFilters: f }) => Boolean(query || f?.isbn || f?.author || f?.subject || f?.publisher),
    { path: ["advancedFilters"], error: "Add a title, author, ISBN, publisher, or subject to search books." },
);

const gameAdvancedSearchSchema = z.object({
    query: optionalQuerySchema("Game"),
    advancedFilters: gameAdvancedSearchFiltersSchema.optional(),
}).superRefine(({ query, advancedFilters: f }, ctx) => {
    if (f?.releaseYearFrom && f.releaseYearTo && f.releaseYearFrom > f.releaseYearTo) {
        ctx.addIssue({ code: "custom", path: ["advancedFilters", "releaseYearFrom"], message: "The first release year must be before the last release year." });
    }
    const hasCriterion = query.length > 0 || [f?.genreId, f?.platformId, f?.releaseYearTo, f?.minimumRating, f?.releaseYearFrom].some(v => v !== undefined);
    if (!hasCriterion) {
        ctx.addIssue({ code: "custom", path: ["advancedFilters"], message: "Add a title or at least one game filter." });
    }
});

const tmdbAdvancedSearchSchema = z.object({
    advancedFilters: tmdbAdvancedSearchFiltersSchema.optional(),
    query: z.string().trim().min(2, "Enter at least two characters to search."),
});

const advancedSearchSchemaByProvider: Partial<Record<ApiProviderType, z.ZodType>> = {
    [ApiProviderType.TMDB]: tmdbAdvancedSearchSchema,
    [ApiProviderType.BOOKS]: bookAdvancedSearchSchema,
    [ApiProviderType.IGDB]: gameAdvancedSearchSchema,
};

export const supportsAdvancedSearch = (provider: ApiProviderType) => provider in advancedSearchSchemaByProvider;

export const validateAdvancedSearch = (provider: ApiProviderType, query: string, filters?: AdvancedSearchFilters) => {
    const result = advancedSearchSchemaByProvider[provider]?.safeParse({ query, advancedFilters: filters });
    return result && !result.success ? result.error.issues[0]?.message : undefined;
};

export const cleanAdvancedSearchFilters = (filters: AdvancedSearchFilters): AdvancedSearchFilters =>
    advancedSearchFiltersSchema.parse(filters);


export const profileHeaderSearchSchema = z.object({
    usernameNotice: z.literal("assigned").optional().catch(undefined),
});

export const achievementTabSearchSchema = createActiveTabSearchSchema(
    z.union([z.literal("all"), z.literal("pinned"), z.enum(AchievementCategory)]),
    "all",
);

export const trendsSearchSchema = createActiveTabSearchSchema(
    z.union([z.literal("all"), z.enum(TREND_MEDIA_TYPES)]),
    "all",
);

export const globalSearchSchema = z.object({
    query: optionalTrimmedSearchFieldSchema,
    page: coercedPageFieldSchema.default(1).catch(1),
    advancedFilters: urlAdvancedSearchFiltersSchema.optional().catch(undefined),
    apiProvider: z.enum(ApiProviderType).default(ApiProviderType.TMDB).catch(ApiProviderType.TMDB),
});

export const commandPaletteSearchSchema = z.object({
    query: z.string().trim().min(2).max(100),
});

export const navbarSearchSchema = z.object({
    query: z.string().trim(),
    page: coercedPageFieldSchema,
    apiProvider: z.enum(ApiProviderType),
    advancedFilters: advancedSearchFiltersSchema.optional(),
}).superRefine(({ query, apiProvider, advancedFilters }, ctx) => {
    if (advancedFilters && advancedFilters.provider !== apiProvider) {
        ctx.addIssue({ code: "custom", path: ["advancedFilters", "provider"], message: "The advanced filters do not match the selected search provider." });
        return;
    }

    const result = advancedSearchSchemaByProvider[apiProvider]?.safeParse({ query, advancedFilters });
    if (result && !result.success) {
        result.error.issues.forEach(issue => ctx.addIssue({ code: "custom", path: issue.path, message: issue.message }));
    }
});
