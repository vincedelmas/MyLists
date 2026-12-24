import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSaveMediaOfYearMutation = createMutationHook(
    (input: Parameters<typeof rpc.stats.saveMediaOfYear>[0]) => rpc.stats.saveMediaOfYear(input),
    { invalidation: "active" },
);

export const useGenerateMediaOfYearImageMutation = createMutationHook(
    (input: Parameters<typeof rpc.stats.generateMediaOfYearImage>[0]) => rpc.stats.generateMediaOfYearImage(input),
    {
        invalidation: "none",
        noErrorToast: true,
    },
);
