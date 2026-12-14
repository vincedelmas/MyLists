import * as z from "zod";
import {ActivityKind} from "@/lib/utils/enums";
import {MAX_ACTIVITY_YEAR, MIN_ACTIVITY_DATE, MIN_ACTIVITY_YEAR} from "@/lib/utils/constants";
import {isValidActivityDate} from "@/lib/utils/media/activity";
import {calendarDateRangeToISOString} from "@/lib/utils/formatting/date";
import {mediaTabSearchSchema} from "@/lib/schemas/search.schema";
import {mediaListSearchFiltersSchema} from "@/lib/schemas/media-lists.schema";
import {sanitizeMediaRangeFilters, withMediaRangeRefinements} from "@/lib/schemas/media-filters.schema";
import {mediaBrowseCommonFiltersShape, mediaBrowseSafeSearchShape, mediaDisplayEnumSchema} from "@/lib/schemas/media-browse.schema";
import {
    coercedBooleanFieldSchema,
    coercedPageFieldSchema,
    coercedPositiveIntFieldSchema,
    mediaTypeFieldSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type ActivitySort = z.infer<typeof activitySortSchema>;
export type ActivityPeriod = z.infer<typeof activityPeriodSchema>;
export type BulkHideActivity = z.infer<typeof bulkHideActivitySchema>;
export type AddMonthlyActivity = z.infer<typeof addMonthlyActivitySchema>;
export type BulkHideActivityInput = z.input<typeof bulkHideActivitySchema>;
export type MonthlyActivityFilters = z.infer<typeof monthlyActivitySchema>;
export type AddMonthlyActivityInput = z.input<typeof addMonthlyActivitySchema>;
export type MonthlyActivitySearch = z.infer<typeof monthlyActivitySearchSchema>;
export type MonthlyActivityFields = z.infer<typeof monthlyActivityFieldsSchema>;
export type MonthlyActivityFieldsInput = z.input<typeof monthlyActivityFieldsSchema>;
export type MonthlyActivityStatsFilters = z.infer<typeof monthlyActivityStatsSchema>;
export type UpdateMonthlyActivity = z.infer<typeof updateMonthlyActivityPayloadSchema>;
export type MonthlyActivityFilterOptions = z.infer<typeof monthlyActivityFilterOptionsSchema>;
export type MonthlyActivityFilterSearch = z.infer<typeof monthlyActivityFilterSearchSchema>;


const activityPeriodSchema = z.enum(["month", "year"]);
const activitySortSchema = z.enum(["latest", "oldest", "title_asc", "title_desc", "time_desc", "time_asc"]);

const { activity: _omitActivity, ...activityCommonFiltersShape } = mediaBrowseCommonFiltersShape;
const { activity: _omitSafeActivity, ...activitySafeFiltersShape } = mediaBrowseSafeSearchShape;


export const monthlyActivitySearchSchema = z.object({
    year: z.preprocess((val) => {
        const year = Number(val);
        return Number.isInteger(year) && year >= MIN_ACTIVITY_YEAR && year <= MAX_ACTIVITY_YEAR
            ? String(year)
            : String(new Date().getFullYear());
    }, z.string()),
    month: z.preprocess((val) => {
        const month = Number(val);
        return Number.isInteger(month) && month >= 1 && month <= 12 ? String(month) : String(new Date().getMonth() + 1);
    }, z.string()),
    ...activitySafeFiltersShape,
    page: coercedPageFieldSchema.optional().default(1).catch(1),
    view: activityPeriodSchema.optional().default("month").catch("month"),
    sorting: activitySortSchema.optional().default("latest").catch("latest"),
    display: mediaDisplayEnumSchema.optional().default("grid").catch("grid"),
    activityKind: z.enum(ActivityKind).optional().default(ActivityKind.ALL).catch(ActivityKind.ALL),
    activeTab: mediaTabSearchSchema.shape.activeTab,
    hiddenOnly: coercedBooleanFieldSchema.optional().default(false).catch(false),
}).transform(sanitizeMediaRangeFilters);

const monthlyActivityBaseSchema = z.strictObject({
    username: usernameFieldSchema,
    ...activityCommonFiltersShape,
    year: coercedPositiveIntFieldSchema.min(MIN_ACTIVITY_YEAR).max(MAX_ACTIVITY_YEAR),
    sorting: activitySortSchema.optional().default("latest"),
    view: activityPeriodSchema.optional().default("month"),
    hiddenOnly: coercedBooleanFieldSchema.optional().default(false),
    page: coercedPageFieldSchema.optional().default(1),
    month: coercedPositiveIntFieldSchema.min(1).max(12),
    activityKind: z.enum(ActivityKind).optional().default(ActivityKind.ALL),
    activeTab: z.union([mediaTypeFieldSchema, z.literal("all")]).optional().default("all"),
});

export const monthlyActivitySchema = withMediaRangeRefinements(monthlyActivityBaseSchema);

export const monthlyActivityStatsSchema = monthlyActivityBaseSchema.pick({
    year: true,
    view: true,
    month: true,
    username: true,
});

export const monthlyActivityFilterOptionsSchema = monthlyActivityStatsSchema.extend({
    hiddenOnly: coercedBooleanFieldSchema.optional().default(false),
});

export const monthlyActivityFilterSearchSchema = monthlyActivityFilterOptionsSchema.extend({
    ...mediaListSearchFiltersSchema.omit({ username: true }).shape,
});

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
    .refine((data) => Object.values(data).some((val) => val !== undefined), {
        message: "Provide at least one field to update.", path: ["lastActivityAt"],
    });

export const updateMonthlyActivitySchema = z.object({
    activityId: coercedPositiveIntFieldSchema,
    payload: updateMonthlyActivityPayloadSchema,
});

export const addMonthlyActivitySchema = monthlyActivityFieldsSchema.extend({
    mediaType: mediaTypeFieldSchema,
    mediaId: z.coerce.number().int().positive("Choose a media first."),
}).refine((data) => data.progressGained > 0 || data.hadCompletion || data.redoGained > 0, {
    message: "Add progress, a completion, or at least one redo.",
    path: ["progressGained"],
});

export const bulkHideActivitySchema = z.object({
    endDate: z.string().trim().pipe(z.iso.date()),
    startDate: z.string().trim().pipe(z.iso.date()),
    mediaType: z.union([mediaTypeFieldSchema, z.literal("all")]).optional()
        .transform((mediaType) => mediaType === "all" ? undefined : mediaType),
}).refine((data) => calendarDateRangeToISOString(data.startDate, data.endDate) !== null, {
    message: "Start date must be before end date.", path: ["endDate"],
});

export const removeMonthlyActivitySchema = z.object({
    activityId: coercedPositiveIntFieldSchema,
});
