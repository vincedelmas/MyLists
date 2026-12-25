import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useCreateFeatureRequestMutation = createMutationHook(
    rpc.featureVotes.create,
    {
        invalidation: "active",
        successToastMessage: "Feature request submitted successfully!",
    },
);


export const useToggleFeatureVoteMutation = createMutationHook(
    rpc.featureVotes.toggleVote,
    { invalidation: "active" },
);


export const useAdminUpdateFeatureMutation = createMutationHook(
    rpc.featureVotes.updateStatus,
    { invalidation: "active" },
);


export const useAdminDeleteFeatureMutation = createMutationHook(
    rpc.featureVotes.delete,
    { invalidation: "active" },
);
