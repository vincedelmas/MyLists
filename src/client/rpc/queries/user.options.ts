import {queryOptions} from "@tanstack/react-query";
import {HighlightedMediaTab} from "@/shared/types/profile-custom.types";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import type {HallOfFameSearch, StatsActiveTab} from "@/shared/schemas/stats.schema";
import {highlightedMediaSearchSchema} from "@/shared/schemas/user-settings.schema";
import {rpc} from "@/client/rpc/client";


export const profileHeaderOptions = (username: string) => queryOptions({
    queryKey: ["profile", "header", username],
    queryFn: () => rpc.profile.getHeader({ username }),
});


export const profileOptions = (username: string) => queryOptions({
    queryKey: ["profile", username],
    queryFn: () => rpc.profile.get({ username }),
});


export const profileRecentFeedOptions = (username: string) => queryOptions({
    queryKey: ["profile", "recent-feed", username],
    queryFn: () => rpc.profile.getRecentFeed({ username }),
});


export const profileSummaryOptions = (username: string) => queryOptions({
    queryKey: ["profile", "summary", username],
    queryFn: () => rpc.profile.getSummary({ username }),
});


export const profileCustomOptions = queryOptions({
    queryKey: ["settings", "profile-custom"],
    queryFn: () => rpc.settings.getProfileCustom(),
});


export const accountSecurityOptions = queryOptions({
    queryKey: ["account", "security"],
    queryFn: () => rpc.settings.getAccountSecurity(),
});


export const profileCustomSearchOptions = (tab: HighlightedMediaTab, query: string, activeOnly = false) => {
    const parsedSearch = highlightedMediaSearchSchema.safeParse({ tab, query, activeOnly });

    return queryOptions({
        queryKey: ["settings", "profile-custom", "search", tab, query, activeOnly],
        queryFn: () => {
            if (!parsedSearch.success) {
                return [];
            }
            return rpc.settings.searchProfileCustom(parsedSearch.data);
        },
        enabled: parsedSearch.success,
        staleTime: 60 * 1000,
    });
};


export const followersOptions = (username: string, page = 1) => queryOptions({
    queryKey: ["followers", username, page],
    queryFn: () => rpc.profile.getFollowers({ username, page }),
});


export const followsOptions = (username: string, page = 1) => queryOptions({
    queryKey: ["follows", username, page],
    queryFn: () => rpc.profile.getFollows({ username, page }),
});


export const allUpdatesOptions = (username: string, filters: SimpleSearch) => queryOptions({
    queryKey: ["allUpdates", username, filters],
    queryFn: () => rpc.profile.getAllUpdates({ ...filters, username }),
});


export const hallOfFameOptions = (search: HallOfFameSearch) => queryOptions({
    queryKey: ["hof", search],
    queryFn: () => rpc.stats.getHallOfFame(search),
});


export const achievementOptions = (username: string) => queryOptions({
    queryKey: ["achievementPage", username],
    queryFn: () => rpc.achievements.getUserPage({ username }),
});


export const userStatsOptions = (username: string, activeTab: StatsActiveTab) => queryOptions({
    queryKey: ["userStats", username, activeTab],
    queryFn: () => rpc.stats.getUserStats({ username, activeTab }),
});


export const platformStatsOptions = (activeTab: StatsActiveTab) => queryOptions({
    queryKey: ["platformStats", activeTab],
    queryFn: () => rpc.stats.getPlatformStats({ activeTab }),
});


export const randomPublicProfile = queryOptions({
    queryKey: ["profile", "random-public"],
    queryFn: () => rpc.profile.getRandomPublic(),
    refetchOnMount: "always",
});
