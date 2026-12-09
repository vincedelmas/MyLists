import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {
    postAbandonWhichCameFirstRun,
    postAnswerWhichCameFirstRound,
    postResetWhichCameFirstStats,
    postStartWhichCameFirstRun,
} from "@/lib/server/functions/which-came-first";


export const useStartWCFRunMutation = createMutationHook(postStartWhichCameFirstRun, { invalidation: "active" });
export const useAnswerWCFRoundMutation = createMutationHook(postAnswerWhichCameFirstRound, { invalidation: "none" });
export const useAbandonWCFRunMutation = createMutationHook(postAbandonWhichCameFirstRun, { invalidation: "active" });
export const useResetWCFStatsMutation = createMutationHook(postResetWhichCameFirstStats, {
    invalidation: "active",
    successToastMessage: "Which Came First statistics reset.",
});
