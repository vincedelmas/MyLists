import {postGenerateMediaOfYearImage, postSaveMediaOfYear} from "@/lib/server/functions/media-of-year";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";


export const useSaveMediaOfYearMutation = createMutationHook(postSaveMediaOfYear, { invalidation: "active" });

export const useGenerateMediaOfYearImageMutation = createMutationHook(postGenerateMediaOfYearImage, {
    invalidation: "none",
    noErrorToast: true,
});
