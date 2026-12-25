import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useStartWCFRunMutation = createMutationHook(
    rpc.miniGames.whichCameFirst.startRun,
    { invalidation: "active" },
);


export const useAnswerWCFRoundMutation = createMutationHook(
    rpc.miniGames.whichCameFirst.answerRound,
    { invalidation: "none" },
);


export const useAbandonWCFRunMutation = createMutationHook(
    rpc.miniGames.whichCameFirst.abandonRun,
    { invalidation: "active" },
);


export const useResetWCFStatsMutation = createMutationHook(
    () => rpc.miniGames.whichCameFirst.resetStats(),
    {
        invalidation: "active",
        successToastMessage: "Which Came First statistics reset.",
    },
);
