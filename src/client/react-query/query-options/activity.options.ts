import type {MediaType} from "@/shared/utils/enums";
import {queryOptions} from "@tanstack/react-query";
import type {MonthlyActivitySearch} from "@/shared/schemas/activity.schema";
import {getMonthlyActivity, getMonthlyActivityFilterOptions, getMonthlyActivityMediaSearch, getMonthlyActivityStats} from "@/server/functions/user-monthly-activity";


type MonthlyActivityStatsSearchOpts = Pick<MonthlyActivitySearch, "year" | "month" | "view">;
type MonthlyActivityFilterOptionsSearch = MonthlyActivityStatsSearchOpts & Pick<MonthlyActivitySearch, "hiddenOnly">;


export const monthlyActivityStatsOptions = (username: string, search: MonthlyActivityStatsSearchOpts) => {
    return queryOptions({
        queryKey: ["monthly-activity", username, "stats", search],
        queryFn: () => getMonthlyActivityStats({ data: { username, ...search } }),
        staleTime: Infinity,
    });
}


export const monthlyActivityOptions = (username: string, filters: Omit<MonthlyActivitySearch, "display">) => {
    return queryOptions({
        queryKey: ["monthly-activity", username, "rows", filters],
        queryFn: () => getMonthlyActivity({ data: { username, ...filters } }),
    });
};


export const monthlyActivityFilterOptionsQuery = (username: string, scope: MonthlyActivityFilterOptionsSearch) => {
    return queryOptions({
        queryKey: ["monthly-activity", username, "filters", scope] as const,
        queryFn: () => getMonthlyActivityFilterOptions({ data: { username, ...scope } }),
    });
};


export const monthlyActivityMediaSearchOptions = (mediaType: MediaType, query: string) => {
    return queryOptions({
        queryKey: ["activity-user-media-search", mediaType, query],
        queryFn: () => getMonthlyActivityMediaSearch({ data: { mediaType, query } }),
        enabled: query.trim().length >= 2,
        staleTime: 30 * 1000,
    });
}
