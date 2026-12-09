import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {
    postAdminDeleteFeatureRequest,
    postAdminUpdateFeatureStatus,
    postCreateFeatureRequest,
    postToggleFeatureVote,
} from "@/lib/server/functions/feature-votes";


export const useCreateFeatureRequestMutation = createMutationHook(postCreateFeatureRequest, {
    invalidation: "active",
    successToastMessage: "Feature request submitted successfully!",
});

export const useToggleFeatureVoteMutation = createMutationHook(postToggleFeatureVote, { invalidation: "active" });
export const useAdminUpdateFeatureMutation = createMutationHook(postAdminUpdateFeatureStatus, { invalidation: "active" });
export const useAdminDeleteFeatureMutation = createMutationHook(postAdminDeleteFeatureRequest, { invalidation: "active" });
