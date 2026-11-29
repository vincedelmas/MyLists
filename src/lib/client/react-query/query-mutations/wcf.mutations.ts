import {useMutation} from "@tanstack/react-query";
import {postAbandonWhichCameFirstRun, postAnswerWhichCameFirstRound, postResetWhichCameFirstStats, postStartWhichCameFirstRun} from "@/lib/server/functions/which-came-first";


export const useStartWCFRunMutation = () => {
    return useMutation({
        mutationFn: postStartWhichCameFirstRun,
        meta: { invalidation: "active" },
    });
};


export const useAnswerWCFRoundMutation = () => useMutation({
    mutationFn: postAnswerWhichCameFirstRound,
    meta: { invalidation: "none" },
});


export const useAbandonWCFRunMutation = () => {
    return useMutation({
        mutationFn: postAbandonWhichCameFirstRun,
        meta: { invalidation: "active" },
    });
};


export const useResetWCFStatsMutation = () => {
    return useMutation({
        mutationFn: postResetWhichCameFirstStats,
        meta: {
            invalidation: "active",
            successToastMessage: "Which Came First statistics reset.",
        },
    });
};
