import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const dailyMediadleOptions = queryOptions({
    queryKey: ["daily-mediadle"],
    queryFn: () => rpc.miniGames.moviedle.getDaily(),
});


export const mediadleLeaderboardOptions = queryOptions({
    queryKey: ["mediadle-leaderboard"],
    queryFn: () => rpc.miniGames.moviedle.getLeaderboard(),
    staleTime: 5 * 60 * 1000,
});


export const mediadleSuggestionsOptions = (query: string) => {
    const trimmedQuery = query.trim();

    return queryOptions({
        queryKey: ["mediadleSuggestions", trimmedQuery],
        queryFn: () => rpc.miniGames.moviedle.getSuggestions({ query: trimmedQuery }),
        staleTime: 2 * 60 * 1000,
        enabled: trimmedQuery.length >= 1,
    });
};
