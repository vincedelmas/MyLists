import {useMutation, useQueryClient} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {CollectionDetailsReadData, collectionDetailsReadQueryKey} from "@/client/rpc/queries/collections.options";


const COLLECTION_DIALOG_QUERY_KEYS = [
    ["collections", "memberships"],
    ["details", "collections", "community"],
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
        invalidateKeys: [["collections", "user"], ["collections", "community"], ["profile-pins"]],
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
            queryClient.setQueriesData<CollectionDetailsReadData>({ queryKey: collectionDetailsReadQueryKey(collectionId) }, (oldData) => {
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
