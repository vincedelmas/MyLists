import {useMutation, useQueryClient} from "@tanstack/react-query";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {CollectionDetailsReadData, collectionDetailsReadQueryKey} from "@/lib/client/react-query/query-options/collections.options";
import {
    postAddMediaToCollection,
    postCopyCollection,
    postCreateCollection,
    postDeleteCollection,
    postRemoveMediaFromCollection,
    postToggleCollectionLike,
    postUpdateCollection,
} from "@/lib/server/functions/collections";


const COLLECTION_DIALOG_QUERY_KEYS = [
    ["collections", "memberships"],
    ["details", "collections", "community"],
] as const;


export const useCreateCollectionMutation = createMutationHook(postCreateCollection, {
    successToastMessage: "New collection created!",
    invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
});


export const useUpdateCollectionMutation = createMutationHook(postUpdateCollection, {
    successToastMessage: "Collection updated successfully!",
});


export const useDeleteCollectionMutation = createMutationHook(postDeleteCollection, {
    successToastMessage: "Collection deleted successfully!",
    invalidateKeys: [["collections", "user"], ["collections", "community"], ["profile-pins"]],
});


export const useCopyCollectionMutation = createMutationHook(postCopyCollection, {
    successToastMessage: "Collection copied successfully!",
});


export const useAddMediaToCollectionMutation = createMutationHook(postAddMediaToCollection, {
    invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
});


export const useRemoveMediaFromCollectionMutation = createMutationHook(postRemoveMediaFromCollection, {
    invalidateKeys: COLLECTION_DIALOG_QUERY_KEYS,
});


export const useToggleCollectionLikeMutation = (collectionId: number) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postToggleCollectionLike,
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
