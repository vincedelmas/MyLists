import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";


export const RELEASE_CALENDAR_MEDIA_TYPES = [
    MediaType.SERIES,
    MediaType.ANIME,
    MediaType.MOVIES,
    MediaType.GAMES,
] as const;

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
