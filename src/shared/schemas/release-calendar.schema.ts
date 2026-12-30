import * as z from "zod";
import {RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";


export const RELEASE_CALENDAR_MEDIA_TYPES = RELEASE_NOTIFICATION_MEDIA_TYPES;

export type ReleaseCalendarRange = z.infer<typeof releaseCalendarRangeSchema>;
export type ReleaseCalendarSearch = z.infer<typeof releaseCalendarSearchSchema>;


export const releaseCalendarSearchSchema = z.object({
    date: z.iso.date().optional().catch(undefined),
    view: z.enum(["month", "week"]).optional().catch(undefined),
    mediaType: z.enum(RELEASE_CALENDAR_MEDIA_TYPES).optional().catch(undefined),
});

export const releaseCalendarRangeSchema = z.object({
    startDate: z.iso.date(),
    endDate: z.iso.date(),
}).refine(({ startDate, endDate }) =>
    startDate <= endDate
    && Date.parse(endDate) - Date.parse(startDate) <= 41 * 86400000, {
    error: "Choose a date range of up to six weeks.",
});
