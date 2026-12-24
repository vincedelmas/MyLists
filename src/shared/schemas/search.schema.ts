import * as z from "zod";
import {MAX_PAGINATION_PAGE} from "@/shared/utils/constants";
import {ApiProviderType, MediaType} from "@/shared/utils/enums";
import {coercedPositiveIntFieldSchema, searchValidator} from "@/shared/schemas/common.schema";


export type AdvancedSearchFilters = z.infer<typeof advancedSearchFiltersSchema>;
export type BookAdvancedSearchFilters = Extract<AdvancedSearchFilters, { provider: typeof ApiProviderType.BOOKS }>;
export type GameAdvancedSearchFilters = Extract<AdvancedSearchFilters, { provider: typeof ApiProviderType.IGDB }>;
export type TmdbAdvancedSearchFilters = Extract<AdvancedSearchFilters, { provider: typeof ApiProviderType.TMDB }>;

export const TREND_MEDIA_TYPES = [MediaType.SERIES, MediaType.MOVIES, MediaType.GAMES] as const;

const ADVANCED_SEARCH_PROVIDERS = new Set<ApiProviderType>([
    ApiProviderType.TMDB,
    ApiProviderType.BOOKS,
    ApiProviderType.IGDB,
]);


const optionalTrimmed = <T extends z.ZodType>(schema: T, lowercase = false) => z.preprocess(
    (value) => typeof value === "string" ? (lowercase ? value.trim().toLowerCase() : value.trim()) || undefined : value,
    schema.optional(),
);

const optionalAdvancedTextSchema = optionalTrimmed(z.string().max(120));
const optionalAdvancedYearSchema = z.number()
    .int("Enter a whole release year.")
    .min(1870, "Release years must be between 1870 and 2200.")
    .max(2200, "Release years must be between 1870 and 2200.")
    .optional();


const advancedSearchFiltersSchema = z.discriminatedUnion("provider", [
    z.strictObject({
        releaseYear: optionalAdvancedYearSchema,
        provider: z.literal(ApiProviderType.TMDB),
        mediaType: z.enum([MediaType.MOVIES, MediaType.SERIES]).optional(),
    }).refine(f => f.releaseYear === undefined || f.mediaType !== undefined, {
        path: ["mediaType"],
        error: "Choose Movies or TV shows to filter by year.",
    }),
    z.strictObject({
        isbn: optionalTrimmed(
            z.string().max(32).refine(v => /^(?:\d{9}[\dX]|\d{13})$/i.test(v.replace(/[\s-]/g, "")), "Enter a valid ISBN-10 or ISBN-13."),
        ),
        author: optionalAdvancedTextSchema,
        subject: optionalAdvancedTextSchema,
        language: optionalTrimmed(z.string().regex(/^[a-z]{2}$/, "Enter a two-letter language code."), true),
        publisher: optionalAdvancedTextSchema,
        provider: z.literal(ApiProviderType.BOOKS),
        orderBy: z.enum(["relevance", "newest"]).optional(),
        printType: z.enum(["books", "magazines"]).optional(),
        availability: z.enum(["partial", "full", "free-ebooks", "paid-ebooks", "ebooks"]).optional(),
    }),
    z.strictObject({
        provider: z.literal(ApiProviderType.IGDB),
        releaseYearTo: optionalAdvancedYearSchema,
        releaseYearFrom: optionalAdvancedYearSchema,
        genreId: z.number().int().positive().optional(),
        platformId: z.number().int().positive().optional(),
        minimumRating: z.number().min(0).max(100).optional(),
    }),
]);


const getAdvancedSearchIssues = (
    provider: ApiProviderType,
    rawQuery: string,
    rawFilters?: AdvancedSearchFilters,
): { path: (string | number)[]; message: string }[] => {
    const query = rawQuery.trim();
    const issues: { path: (string | number)[]; message: string }[] = [];

    let filters = rawFilters;
    if (rawFilters !== undefined) {
        if (rawFilters.provider !== provider) {
            return [{ path: ["advancedFilters", "provider"], message: "The advanced filters do not match the selected search provider." }];
        }
        const parsed = advancedSearchFiltersSchema.safeParse(rawFilters);
        if (!parsed.success) {
            return parsed.error.issues.map(i => ({ path: ["advancedFilters", ...i.path.filter((p): p is string | number => typeof p !== "symbol")], message: i.message }));
        }
        filters = parsed.data;
    }

    if (provider === ApiProviderType.TMDB) {
        if (query.length < 2) {
            issues.push({ path: ["query"], message: "Enter at least two characters to search." });
        }
    }
    else if (provider === ApiProviderType.BOOKS) {
        if (query.length > 0 && query.length < 2) {
            issues.push({ path: ["query"], message: "Book titles must contain at least two characters." });
        }
        const f = filters?.provider === ApiProviderType.BOOKS ? filters : undefined;
        if (!query && !f?.isbn && !f?.author && !f?.subject && !f?.publisher) {
            issues.push({ path: ["advancedFilters"], message: "Add a title, author, ISBN, publisher, or subject to search books." });
        }
    }
    else if (provider === ApiProviderType.IGDB) {
        if (query.length > 0 && query.length < 2) {
            issues.push({ path: ["query"], message: "Game titles must contain at least two characters." });
        }
        const f = filters?.provider === ApiProviderType.IGDB ? filters : undefined;
        if (f?.releaseYearFrom && f.releaseYearTo && f.releaseYearFrom > f.releaseYearTo) {
            issues.push({ path: ["advancedFilters", "releaseYearFrom"], message: "The first release year must be before the last release year." });
        }
        const hasCriterion = query.length > 0 || [f?.genreId, f?.platformId, f?.releaseYearTo, f?.minimumRating, f?.releaseYearFrom].some(v => v !== undefined);
        if (!hasCriterion) {
            issues.push({ path: ["advancedFilters"], message: "Add a title or at least one game filter." });
        }
    }

    return issues;
};


export const supportsAdvancedSearch = (provider: ApiProviderType) => ADVANCED_SEARCH_PROVIDERS.has(provider);

export const validateAdvancedSearch = (provider: ApiProviderType, query: string, filters?: AdvancedSearchFilters) => {
    if (!ADVANCED_SEARCH_PROVIDERS.has(provider)) return undefined;
    return getAdvancedSearchIssues(provider, query, filters)[0]?.message;
};

export const cleanAdvancedSearchFilters = (filters: AdvancedSearchFilters): AdvancedSearchFilters =>
    advancedSearchFiltersSchema.parse(filters);


const parseUrlAdvancedFilters = (raw: unknown): AdvancedSearchFilters | undefined => {
    if (!raw || typeof raw !== "object" || !("provider" in raw)) return undefined;
    const provider = (raw as { provider?: unknown }).provider;
    const branch = advancedSearchFiltersSchema.options.find(opt => opt.shape.provider.value === provider);
    if (!branch) return undefined;

    const cleaned: Record<string, unknown> = { provider };
    for (const [key, field] of Object.entries(branch.shape)) {
        if (key === "provider") continue;
        const parsed = (field as z.ZodType).safeParse((raw as Record<string, unknown>)[key]);
        if (parsed.success && parsed.data !== undefined) cleaned[key] = parsed.data;
    }

    const validated = branch.safeParse(cleaned);
    return validated.success ? validated.data : undefined;
};

const validProviders = new Set<string>(Object.values(ApiProviderType));

export const validateGlobalSearch = searchValidator((raw) => {
    const pageParsed = coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).safeParse(raw.page);
    return {
        query: typeof raw.query === "string" ? raw.query.trim() : undefined,
        page: pageParsed.success ? pageParsed.data : 1,
        advancedFilters: parseUrlAdvancedFilters(raw.advancedFilters),
        apiProvider: typeof raw.apiProvider === "string" && validProviders.has(raw.apiProvider)
            ? raw.apiProvider as ApiProviderType
            : ApiProviderType.TMDB,
    };
});


export const navbarSearchSchema = z.object({
    query: z.string().trim(),
    page: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE),
    apiProvider: z.enum(ApiProviderType),
    advancedFilters: advancedSearchFiltersSchema.optional(),
}).superRefine(({ query, apiProvider, advancedFilters }, ctx) => {
    if (advancedFilters && advancedFilters.provider !== apiProvider) {
        ctx.addIssue({ code: "custom", path: ["advancedFilters", "provider"], message: "The advanced filters do not match the selected search provider." });
        return;
    }

    if (!ADVANCED_SEARCH_PROVIDERS.has(apiProvider)) return;
    for (const issue of getAdvancedSearchIssues(apiProvider, query, advancedFilters)) {
        ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
    }
});
