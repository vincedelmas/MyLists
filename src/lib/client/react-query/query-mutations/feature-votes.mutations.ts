import {MutationMeta, useMutation} from "@tanstack/react-query";
import {postAdminDeleteFeatureRequest, postAdminUpdateFeatureStatus, postCreateFeatureRequest, postToggleFeatureVote} from "@/lib/server/functions/feature-votes";


export const useCreateFeatureRequestMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postCreateFeatureRequest,
        meta: {
            invalidation: "active",
            successToastMessage: "Feature request submitted successfully!",
            ...meta,
        },
    });
};


export const useToggleFeatureVoteMutation = () => {
    return useMutation({
        mutationFn: postToggleFeatureVote,
        meta: { invalidation: "active" },
    });
};


export const useAdminUpdateFeatureMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postAdminUpdateFeatureStatus,
        meta: {
            invalidation: "active",
            ...meta,
        },
    });
};


export const useAdminDeleteFeatureMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postAdminDeleteFeatureRequest,
        meta: {
            invalidation: "active",
            ...meta,
        },
    });
};
