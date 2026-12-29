import {orpc} from "@/client/rpc/client";
import {useMutation, useQueryClient} from "@tanstack/react-query";


export const useMoviedleGuessMutation = () => {
    const queryClient = useQueryClient();

    return useMutation(orpc.miniGames.moviedle.guess.mutationOptions({
        onSuccess: ({ completed }) => {
            const invalidations = [queryClient.invalidateQueries({ queryKey: orpc.miniGames.moviedle.getDaily.queryKey() })];
            if (completed) invalidations.push(queryClient.invalidateQueries({ queryKey: orpc.miniGames.moviedle.getLeaderboard.queryKey() }));
            return Promise.all(invalidations);
        },
    }));
};
