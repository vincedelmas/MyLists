import {useMutation, useQueryClient} from "@tanstack/react-query";
import {orpc, rpc} from "@/client/rpc/client";
import type {CollectionDetailsReadData} from "@/client/rpc/types";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


const COLLECTION_DIALOG_QUERY_KEYS = [
    orpc.collections.getMemberships.key(),
    orpc.collections.getMediaCommunity.key(),
] as const;


export const useCreateCollectionMutation = createMutationHook(
    rpc.collections.create,
    {
        successToastMessage: "New collection created!",
        invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
    },
);


export const useUpdateCollectionMutation = createMutationHook(
    rpc.collections.update,
    {
        successToastMessage: "Collection updated successfully!",
    },
);


export const useDeleteCollectionMutation = createMutationHook(
    rpc.collections.delete,
    {
        successToastMessage: "Collection deleted successfully!",
        invalidateKeys: [
            orpc.lists.getCollections.key(),
            orpc.collections.getCommunity.key(),
            orpc.profile.getPins.key(),
            orpc.profile.getOwnPins.key(),
        ],
    },
);


export const useCopyCollectionMutation = createMutationHook(
    rpc.collections.copy,
    {
        successToastMessage: "Collection copied successfully!",
    },
);


export const useAddMediaToCollectionMutation = createMutationHook(
    rpc.collections.addMedia,
    {
        invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
    },
);


export const useRemoveMediaFromCollectionMutation = createMutationHook(
    rpc.collections.removeMedia,
    {
        invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
    },
);


export const useToggleCollectionLikeMutation = (collectionId: number) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.collections.toggleLike>[0]) => rpc.collections.toggleLike(input),
        onSuccess: ({ isLiked, likeCount }) => {
            queryClient.setQueriesData<CollectionDetailsReadData>({ queryKey: orpc.collections.getDetails.key({ input: { collectionId } }) }, (oldData) => {
                if (!oldData) return;
                return {
                    ...oldData,
                    isLiked,
                    collection: {
                        ...oldData.collection,
                        likeCount,
                    },
                };
            });
        },
    });
};
