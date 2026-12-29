import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useStartWCFRunMutation = createMutationHook(orpc.miniGames.whichCameFirst.startRun, { invalidation: "active" });


export const useAnswerWCFRoundMutation = createMutationHook(orpc.miniGames.whichCameFirst.answerRound, { invalidation: "none" });


export const useAbandonWCFRunMutation = createMutationHook(orpc.miniGames.whichCameFirst.abandonRun, { invalidation: "active" });


export const useResetWCFStatsMutation = createMutationHook(orpc.miniGames.whichCameFirst.resetStats, {
    invalidation: "active",
    successToastMessage: "Which Came First statistics reset.",
});
