import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useCreateFeatureRequestMutation = createMutationHook(orpc.featureVotes.create, {
    invalidation: "active",
    successToastMessage: "Feature request submitted successfully!",
});


export const useToggleFeatureVoteMutation = createMutationHook(orpc.featureVotes.toggleVote, { invalidation: "active" });


export const useAdminUpdateFeatureMutation = createMutationHook(orpc.featureVotes.updateStatus, { invalidation: "active" });


export const useAdminDeleteFeatureMutation = createMutationHook(orpc.featureVotes.delete, { invalidation: "active" });
