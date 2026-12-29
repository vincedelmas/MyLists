import {useMutation, useQueryClient} from "@tanstack/react-query";
import {orpc, rpc} from "@/client/rpc/client";


export const useMoviedleGuessMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.miniGames.moviedle.guess>[0]) => rpc.miniGames.moviedle.guess(input),
        onSuccess: ({ completed }) => {
            const invalidations = [queryClient.invalidateQueries({ queryKey: orpc.miniGames.moviedle.getDaily.queryKey() })];
            if (completed) invalidations.push(queryClient.invalidateQueries({ queryKey: orpc.miniGames.moviedle.getLeaderboard.queryKey() }));
            return Promise.all(invalidations);
        },
    });
};
