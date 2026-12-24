import {queryOptions} from "@tanstack/react-query";
import {getUserStats} from "@/server/functions/user-stats";
import {getHallOfFame} from "@/server/functions/hall-of-fame";
import {HighlightedMediaTab} from "@/shared/types/profile-custom.types";
import {getPlatformStats} from "@/server/functions/platform-stats";
import {getUserAchievements} from "@/server/functions/user-achievements";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import type {HallOfFameSearch, StatsActiveTab} from "@/shared/schemas/stats.schema";
import {highlightedMediaSearchSchema} from "@/shared/schemas/user-settings.schema";
import {getAccountSecurity, getProfileCustomSearch, getProfileCustomSettings} from "@/server/functions/user-settings";
import {
    getAllUpdatesHistory,
    getRandomPublicProfile,
    getUserProfile,
    getUserProfileHeader,
    getUserProfileSummary,
    getUserRecentFeed,
    getUsersFollowers,
    getUsersFollows
} from "@/server/functions/user-profile";


export const profileHeaderOptions = (username: string) => queryOptions({
    queryKey: ["profile", "header", username],
    queryFn: () => getUserProfileHeader({ data: { username } }),
});


export const profileOptions = (username: string) => queryOptions({
    queryKey: ["profile", username],
    queryFn: () => getUserProfile({ data: { username } }),
});


export const profileRecentFeedOptions = (username: string) => queryOptions({
    queryKey: ["profile", "recent-feed", username],
    queryFn: () => getUserRecentFeed({ data: { username } }),
});


export const profileSummaryOptions = (username: string) => queryOptions({
    queryKey: ["profile", "summary", username],
    queryFn: () => getUserProfileSummary({ data: { username } }),
});


export const profileCustomOptions = queryOptions({
    queryKey: ["settings", "profile-custom"],
    queryFn: getProfileCustomSettings,
});


export const accountSecurityOptions = queryOptions({
    queryKey: ["account", "security"],
    queryFn: getAccountSecurity,
});


export const profileCustomSearchOptions = (tab: HighlightedMediaTab, query: string, activeOnly = false) => {
    const parsedSearch = highlightedMediaSearchSchema.safeParse({ tab, query, activeOnly });

    return queryOptions({
        queryKey: ["settings", "profile-custom", "search", tab, query, activeOnly],
        queryFn: () => {
            if (!parsedSearch.success) {
                return [];
            }
            return getProfileCustomSearch({ data: parsedSearch.data });
        },
        enabled: parsedSearch.success,
        staleTime: 60 * 1000,
    });
};


export const followersOptions = (username: string, page = 1) => queryOptions({
    queryKey: ["followers", username, page],
    queryFn: () => getUsersFollowers({ data: { username, page } }),
});


export const followsOptions = (username: string, page = 1) => queryOptions({
    queryKey: ["follows", username, page],
    queryFn: () => getUsersFollows({ data: { username, page } }),
});


export const allUpdatesOptions = (username: string, filters: SimpleSearch) => queryOptions({
    queryKey: ["allUpdates", username, filters],
    queryFn: () => getAllUpdatesHistory({ data: { ...filters, username } }),
});


export const hallOfFameOptions = (search: HallOfFameSearch) => queryOptions({
    queryKey: ["hof", search],
    queryFn: () => getHallOfFame({ data: search }),
});


export const achievementOptions = (username: string) => queryOptions({
    queryKey: ["achievementPage", username],
    queryFn: () => getUserAchievements({ data: { username } }),
});


export const userStatsOptions = (username: string, activeTab: StatsActiveTab) => queryOptions({
    queryKey: ["userStats", username, activeTab],
    queryFn: () => getUserStats({ data: { username, activeTab } }),
});


export const platformStatsOptions = (activeTab: StatsActiveTab) => queryOptions({
    queryKey: ["platformStats", activeTab],
    queryFn: () => getPlatformStats({ data: { activeTab } }),
});


export const randomPublicProfile = queryOptions({
    queryKey: ["profile", "random-public"],
    queryFn: getRandomPublicProfile,
    refetchOnMount: "always",
});
