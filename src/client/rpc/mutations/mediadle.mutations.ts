import {useMutation, useQueryClient} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import {dailyMediadleOptions, mediadleLeaderboardOptions} from "@/client/rpc/queries";


export const useMoviedleGuessMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.miniGames.moviedle.guess>[0]) => rpc.miniGames.moviedle.guess(input),
        onSuccess: ({ completed }) => {
            const invalidations = [queryClient.invalidateQueries({ queryKey: dailyMediadleOptions.queryKey })];
            if (completed) invalidations.push(queryClient.invalidateQueries({ queryKey: mediadleLeaderboardOptions.queryKey }));
            return Promise.all(invalidations);
        },
    });
};
