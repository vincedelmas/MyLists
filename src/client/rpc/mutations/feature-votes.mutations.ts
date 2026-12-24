import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useCreateFeatureRequestMutation = createMutationHook(
    (input: Parameters<typeof rpc.featureVotes.create>[0]) => rpc.featureVotes.create(input),
    {
        invalidation: "active",
        successToastMessage: "Feature request submitted successfully!",
    },
);


export const useToggleFeatureVoteMutation = createMutationHook(
    (input: Parameters<typeof rpc.featureVotes.toggleVote>[0]) => rpc.featureVotes.toggleVote(input),
    { invalidation: "active" },
);


export const useAdminUpdateFeatureMutation = createMutationHook(
    (input: Parameters<typeof rpc.featureVotes.updateStatus>[0]) => rpc.featureVotes.updateStatus(input),
    { invalidation: "active" },
);


export const useAdminDeleteFeatureMutation = createMutationHook(
    (input: Parameters<typeof rpc.featureVotes.delete>[0]) => rpc.featureVotes.delete(input),
    { invalidation: "active" },
);
