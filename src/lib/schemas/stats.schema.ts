import * as z from "zod";
import {MediaType} from "@/lib/utils/enums";
import {YEAR_RECAP_FIRST_YEAR} from "@/lib/types/year-recap.types";
import {
    mediaTypeFieldSchema,
    profileSearchSchema,
    simpleSearchSchema,
    usernameFieldSchema,
} from "@/lib/schemas/common.schema";


export type StatsActiveTab = z.infer<typeof statsActiveTabField>;
export type HallOfFameSearch = z.infer<typeof hallOfFameSearchSchema>;


export const HALL_OF_FAME_SORT_KEYS = [
    "normalized",
    "profile",
    "achievements",
    "rare",
    "ultra",
    ...Object.values(MediaType),
] as const;


const statsActiveTabField = profileSearchSchema.shape.activeTab;


export const statsActiveTabSchema = z.object({
    activeTab: statsActiveTabField,
    recap: z.coerce.number().int().min(YEAR_RECAP_FIRST_YEAR).optional().catch(undefined),
});

export const userStatsInputSchema = z.object({
    username: usernameFieldSchema,
    activeTab: statsActiveTabField,
});

export const hallOfFameSearchSchema = simpleSearchSchema.extend({
    sorting: z.enum(HALL_OF_FAME_SORT_KEYS).optional().catch(undefined),
});

export const yearRecapInputSchema = z.object({
    username: usernameFieldSchema,
    year: z.coerce.number().int().min(YEAR_RECAP_FIRST_YEAR).max(2100),
    mediaType: mediaTypeFieldSchema.optional().catch(undefined),
});

export const yearRecapImageInputSchema = z.object({
    year: z.number().int().min(YEAR_RECAP_FIRST_YEAR).max(2100),
    mediaType: mediaTypeFieldSchema.optional(),
});
