import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSaveMediaOfYearMutation = createMutationHook(orpc.stats.saveMediaOfYear, { invalidation: "active" });


export const useGenerateMediaOfYearImageMutation = createMutationHook(orpc.stats.generateMediaOfYearImage, {
    invalidation: "none",
    noErrorToast: true,
});
