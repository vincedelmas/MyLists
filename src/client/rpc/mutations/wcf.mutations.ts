import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useStartWCFRunMutation = createMutationHook(
    (input: Parameters<typeof rpc.miniGames.whichCameFirst.startRun>[0]) => rpc.miniGames.whichCameFirst.startRun(input),
    { invalidation: "active" },
);


export const useAnswerWCFRoundMutation = createMutationHook(
    (input: Parameters<typeof rpc.miniGames.whichCameFirst.answerRound>[0]) => rpc.miniGames.whichCameFirst.answerRound(input),
    { invalidation: "none" },
);


export const useAbandonWCFRunMutation = createMutationHook(
    (input: Parameters<typeof rpc.miniGames.whichCameFirst.abandonRun>[0]) => rpc.miniGames.whichCameFirst.abandonRun(input),
    { invalidation: "active" },
);


export const useResetWCFStatsMutation = createMutationHook(
    () => rpc.miniGames.whichCameFirst.resetStats(),
    {
        invalidation: "active",
        successToastMessage: "Which Came First statistics reset.",
    },
);
