import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSaveMediaOfYearMutation = createMutationHook(
    rpc.stats.saveMediaOfYear,
    { invalidation: "active" },
);

export const useGenerateMediaOfYearImageMutation = createMutationHook(
    rpc.stats.generateMediaOfYearImage,
    {
        invalidation: "none",
        noErrorToast: true,
    },
);
