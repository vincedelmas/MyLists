import {useMutation, useQueryClient} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {CollectionDetailsReadData, collectionDetailsReadQueryKey} from "@/client/rpc/queries/collections.options";


const COLLECTION_DIALOG_QUERY_KEYS = [
    ["collections", "memberships"],
    ["details", "collections", "community"],
] as const;


export const useCreateCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.create>[0]) => rpc.collections.create(input),
    {
        successToastMessage: "New collection created!",
        invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
    },
);


export const useUpdateCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.update>[0]) => rpc.collections.update(input),
    {
        successToastMessage: "Collection updated successfully!",
    },
);


export const useDeleteCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.delete>[0]) => rpc.collections.delete(input),
    {
        successToastMessage: "Collection deleted successfully!",
        invalidateKeys: [["collections", "user"], ["collections", "community"], ["profile-pins"]],
    },
);


export const useCopyCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.copy>[0]) => rpc.collections.copy(input),
    {
        successToastMessage: "Collection copied successfully!",
    },
);


export const useAddMediaToCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.addMedia>[0]) => rpc.collections.addMedia(input),
    {
        invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
    },
);


export const useRemoveMediaFromCollectionMutation = createMutationHook(
    (input: Parameters<typeof rpc.collections.removeMedia>[0]) => rpc.collections.removeMedia(input),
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
