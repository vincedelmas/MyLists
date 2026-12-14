import * as z from "zod";
import {usernameFieldSchema} from "@/lib/schemas/common.schema";
import {profileSearchSchema} from "@/lib/schemas/search.schema";
import {YEAR_RECAP_FIRST_YEAR} from "@/lib/types/year-recap.types";


export type StatsActiveTab = z.infer<typeof statsActiveTabField>;


const statsActiveTabField = profileSearchSchema.shape.activeTab;


export const statsActiveTabSchema = z.object({
    activeTab: statsActiveTabField,
    recap: z.coerce.number().int().min(YEAR_RECAP_FIRST_YEAR).optional().catch(undefined),
});


export const userStatsInputSchema = z.object({
    username: usernameFieldSchema,
    activeTab: statsActiveTabField,
});
