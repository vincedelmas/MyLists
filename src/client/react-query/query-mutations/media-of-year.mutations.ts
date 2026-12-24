import {postGenerateMediaOfYearImage, postSaveMediaOfYear} from "@/server/functions/media-of-year";
import {createMutationHook} from "@/client/react-query/query-mutations/create-mutation-hook";


export const useSaveMediaOfYearMutation = createMutationHook(postSaveMediaOfYear, { invalidation: "active" });

export const useGenerateMediaOfYearImageMutation = createMutationHook(postGenerateMediaOfYearImage, {
    invalidation: "none",
    noErrorToast: true,
});
