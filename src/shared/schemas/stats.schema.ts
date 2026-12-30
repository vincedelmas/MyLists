import * as z from "zod";
import {MediaType} from "@/shared/utils/enums";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {MEDIA_OF_YEAR_MAX_YEAR, MEDIA_OF_YEAR_MIN_YEAR} from "@/shared/types/media-of-year.types";
import {YEAR_RECAP_FIRST_YEAR} from "@/shared/types/year-recap.types";
import {simpleSearchSchema} from "@/shared/schemas/common.schema";


export type StatsActiveTab = z.infer<typeof statsActiveTabSchema>["activeTab"];
export type HallOfFameSearch = z.infer<typeof hallOfFameSearchSchema>;


export const HALL_OF_FAME_SORT_KEYS = [
    "normalized",
    "profile",
    "achievements",
    "rare",
    "ultra",
    ...ALL_MEDIA_TYPES,
] as const;


export const statsActiveTabSchema = z.object({
    activeTab: z.union([z.literal("overview"), z.enum(MediaType)]).default("overview").catch("overview"),
    recap: z.coerce.number().int().min(YEAR_RECAP_FIRST_YEAR).optional().catch(undefined),
});

export const hallOfFameSearchSchema = simpleSearchSchema.extend({
    sorting: z.enum(HALL_OF_FAME_SORT_KEYS).optional().catch(undefined),
});

export const yearRecapInputSchema = z.object({
    year: z.coerce.number().int().min(MEDIA_OF_YEAR_MIN_YEAR).max(MEDIA_OF_YEAR_MAX_YEAR),
    mediaType: z.enum(MediaType).optional().catch(undefined),
});
