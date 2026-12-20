import * as z from "zod";
import {ActivityKind} from "@/lib/utils/enums";
import {isValidActivityDate} from "@/lib/utils/media/activity";
import {calendarDateRangeToISOString} from "@/lib/utils/formatting/date";
import {MAX_ACTIVITY_YEAR, MIN_ACTIVITY_DATE, MIN_ACTIVITY_YEAR} from "@/lib/utils/constants";
import {
    mediaBrowseCommonFiltersSchema,
    mediaDisplayEnumSchema,
    mediaFilterAutocompleteSchema,
    toSafeBrowseSearch,
    withMediaRangeRefinements,
} from "@/lib/schemas/media-filters.schema";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type ActivitySort = z.infer<typeof activitySortSchema>;
export type ActivityPeriod = z.infer<typeof activityPeriodSchema>;
export type AddMonthlyActivity = z.infer<typeof addMonthlyActivitySchema>;
export type MonthlyActivityFilters = z.infer<typeof monthlyActivitySchema>;
export type MonthlyActivitySearch = z.infer<typeof monthlyActivitySearchSchema>;
export type MonthlyActivityFields = z.infer<typeof monthlyActivityFieldsSchema>;
export type MonthlyActivityStatsFilters = z.infer<typeof monthlyActivityStatsSchema>;
export type UpdateMonthlyActivity = z.infer<typeof updateMonthlyActivityPayloadSchema>;
export type MonthlyActivityFilterOptions = z.infer<typeof monthlyActivityFilterOptionsSchema>;
export type MonthlyActivityFilterSearch = z.infer<typeof monthlyActivityFilterSearchSchema>;


const activityPeriodSchema = z.enum(["month", "year"]);
const activitySortSchema = z.enum(["latest", "oldest", "title_asc", "title_desc", "time_desc", "time_asc"]);
const activityCommonFiltersSchema = mediaBrowseCommonFiltersSchema.omit({ activity: true });
const activityYearFieldSchema = coercedPositiveIntFieldSchema.min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR);
const activityMonthFieldSchema = coercedPositiveIntFieldSchema.min(1).max(12);

const activityControlsShape = {
    page: coercedPageFieldSchema.default(1),
    view: activityPeriodSchema.default("month"),
    sorting: activitySortSchema.default("latest"),
    hiddenOnly: coercedBooleanFieldSchema.default(false),
    activityKind: z.enum(ActivityKind).default(ActivityKind.ALL),
    activeTab: z.union([mediaTypeFieldSchema, z.literal("all")]).default("all"),
};

const safeActivityControls = Object.fromEntries(
    Object.entries(activityControlsShape).map(([k, s]) => [k, (s as z.ZodType).catch(() => (s as z.ZodType).parse(undefined))]),
) as { [K in keyof typeof activityControlsShape]: z.ZodCatch<(typeof activityControlsShape)[K]> };


export const monthlyActivitySearchSchema = toSafeBrowseSearch(activityCommonFiltersSchema, {
    ...safeActivityControls,
    display: mediaDisplayEnumSchema.default("grid").catch("grid"),
    year: activityYearFieldSchema.transform(String).catch(() => String(new Date().getFullYear())),
    month: activityMonthFieldSchema.transform(String).catch(() => String(new Date().getMonth() + 1)),
});

const monthlyActivityBaseSchema = activityCommonFiltersSchema.extend({
    ...activityControlsShape,
    username: usernameFieldSchema,
    year: activityYearFieldSchema,
    month: activityMonthFieldSchema,
});

export const monthlyActivitySchema = withMediaRangeRefinements(monthlyActivityBaseSchema);
export const monthlyActivityStatsSchema = monthlyActivityBaseSchema.pick({ year: true, view: true, month: true, username: true });
export const monthlyActivityFilterOptionsSchema = monthlyActivityStatsSchema.extend({ hiddenOnly: coercedBooleanFieldSchema.default(false) });
export const monthlyActivityFilterSearchSchema = monthlyActivityFilterOptionsSchema.extend(mediaFilterAutocompleteSchema.shape);

export const monthlyActivityMediaSearchSchema = z.object({
    mediaType: mediaTypeFieldSchema,
    query: z.string().trim().min(2),
});

export const monthlyActivityFieldsSchema = z.object({
    hidden: z.boolean(),
    hadCompletion: z.boolean(),
    progressGained: z.number().min(0, "Progress must be 0 or more."),
    redoGained: z.number().int("Redo must be a whole number.").min(0, "Redo must be 0 or more."),
    lastActivityAt: z.string().refine(isValidActivityDate, `Date must be between ${MIN_ACTIVITY_DATE} and today.`),
});

const updateMonthlyActivityPayloadSchema = monthlyActivityFieldsSchema
    .partial()
    .refine(d => Object.values(d).some(v => v !== undefined), { error: "Provide at least one field to update.", path: ["lastActivityAt"] });

export const updateMonthlyActivitySchema = z.object({
    activityId: coercedPositiveIntFieldSchema,
    payload: updateMonthlyActivityPayloadSchema,
});

export const addMonthlyActivitySchema = monthlyActivityFieldsSchema.extend({
    mediaType: mediaTypeFieldSchema,
    mediaId: z.coerce.number().int().positive("Choose a media first."),
}).refine(d => d.progressGained > 0 || d.hadCompletion || d.redoGained > 0, {
    error: "Add progress, a completion, or at least one redo.",
    path: ["progressGained"],
});

export const bulkHideActivitySchema = z.object({
    endDate: z.string().trim().pipe(z.iso.date()),
    startDate: z.string().trim().pipe(z.iso.date()),
    mediaType: z.union([mediaTypeFieldSchema, z.literal("all")]).optional()
        .transform(mediaType => mediaType === "all" ? undefined : mediaType),
}).refine(d => calendarDateRangeToISOString(d.startDate, d.endDate) !== null, {
    error: "Start date must be before end date.", path: ["endDate"],
});

export const removeMonthlyActivitySchema = z.object({
    activityId: coercedPositiveIntFieldSchema,
});
