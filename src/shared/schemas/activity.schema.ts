import * as z from "zod";
import {ActivityKind, MediaType} from "@/shared/utils/enums";
import {calendarDateRangeToISOString, isValidActivityDate} from "@/shared/utils/formatting/date";
import {coercedBooleanFieldSchema, coercedPositiveIntFieldSchema} from "@/shared/schemas/common.schema";
import {MAX_ACTIVITY_YEAR, MAX_PAGINATION_PAGE, MIN_ACTIVITY_DATE, MIN_ACTIVITY_YEAR, PLAYTIME_MAX_MINUTES, REDO_MAX} from "@/shared/utils/constants";
import {mediaBrowseFiltersBaseSchema, MediaDisplay, MediaFilterAutocomplete, safeBrowseSearch, withMediaRangeRefinements} from "@/shared/schemas/media-filters.schema";


export type ActivityPeriod = MonthlyActivityFilters["view"];
export type ActivitySort = MonthlyActivityFilters["sorting"];
export type AddMonthlyActivity = z.infer<typeof addMonthlyActivitySchema>;
export type MonthlyActivityFilters = z.infer<typeof monthlyActivitySchema>;
export type MonthlyActivityFields = z.infer<typeof monthlyActivityFieldsSchema>;
export type MonthlyActivitySearch = ReturnType<typeof validateMonthlyActivitySearch.parse>;
export type UpdateMonthlyActivity = z.infer<typeof updateMonthlyActivitySchema>["payload"];
export type MonthlyActivityFilterSearch = MediaFilterAutocomplete & MonthlyActivityFilterOptions;
export type MonthlyActivityStatsFilters = Pick<MonthlyActivityFilters, "year" | "view" | "month">;
export type MonthlyActivityFilterOptions = Pick<MonthlyActivityFilters, "year" | "view" | "month" | "hiddenOnly">;


const { activity: _a, page: _p, mediaType: _m, library: _l, sorting: _s, ...activityCommonShape } = mediaBrowseFiltersBaseSchema.shape;

export const monthlyActivityFieldsSchema = z.object({
    hidden: z.boolean(),
    hadCompletion: z.boolean(),
    lastActivityAt: z.string().refine(isValidActivityDate, `Date must be between ${MIN_ACTIVITY_DATE} and today.`),
    progressGained: z.number().min(0, "Progress must be 0 or more.").max(PLAYTIME_MAX_MINUTES, `Progress cannot exceed ${PLAYTIME_MAX_MINUTES}.`),
    redoGained: z.number().int("Redo must be a whole number.").min(0, "Redo must be 0 or more.").max(REDO_MAX, `Redo cannot exceed ${REDO_MAX}.`),
});

export const monthlyActivitySchema = withMediaRangeRefinements(z.object({
    ...activityCommonShape,
    view: z.enum(["month", "year"]).default("month"),
    hiddenOnly: coercedBooleanFieldSchema.default(false),
    activityKind: z.enum(ActivityKind).default(ActivityKind.ALL),
    month: coercedPositiveIntFieldSchema.min(1).max(12),
    page: coercedPositiveIntFieldSchema.max(MAX_PAGINATION_PAGE).default(1),
    year: coercedPositiveIntFieldSchema.min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR),
    activeTab: z.union([z.enum(MediaType), z.literal("all")]).default("all"),
    sorting: z.enum(["latest", "oldest", "title_asc", "title_desc", "time_desc", "time_asc"]).default("latest"),
}));

export const validateMonthlyActivitySearch = safeBrowseSearch(monthlyActivitySchema, {
    display: (raw: unknown): MediaDisplay => raw === "table" ? "table" : "grid",
    year: (raw: unknown): string => {
        const parsed = monthlyActivitySchema.shape.year.safeParse(raw);
        return parsed.success ? String(parsed.data) : String(new Date().getFullYear());
    },
    month: (raw: unknown): string => {
        const parsed = monthlyActivitySchema.shape.month.safeParse(raw);
        return parsed.success ? String(parsed.data) : String(new Date().getMonth() + 1);
    },
});

export const monthlyActivityMediaSearchSchema = z.object({
    mediaType: z.enum(MediaType),
    query: z.string().trim().min(2),
});

export const updateMonthlyActivitySchema = z.object({
    activityId: coercedPositiveIntFieldSchema,
    payload: monthlyActivityFieldsSchema
        .partial()
        .refine(d => Object.values(d).some(v => v !== undefined), {
            error: "Provide at least one field to update.",
            path: ["lastActivityAt"],
        }),
});

export const addMonthlyActivitySchema = monthlyActivityFieldsSchema.extend({
    mediaType: z.enum(MediaType),
    mediaId: z.coerce.number().int().positive("Choose a media first."),
}).refine(d => d.progressGained > 0 || d.hadCompletion || d.redoGained > 0, {
    error: "Add progress, a completion, or at least one redo.",
    path: ["progressGained"],
});

export const bulkHideActivitySchema = z.object({
    endDate: z.string().trim().pipe(z.iso.date()),
    startDate: z.string().trim().pipe(z.iso.date()),
    mediaType: z.union([z.enum(MediaType), z.literal("all")]).optional()
        .transform(mediaType => mediaType === "all" ? undefined : mediaType),
}).refine(d => calendarDateRangeToISOString(d.startDate, d.endDate) !== null, {
    error: "Start date must be before end date.", path: ["endDate"],
});
