import {MutationMeta, type QueryClient, useMutation, useQueryClient} from "@tanstack/react-query";
import {CollectionDetailsReadData, collectionDetailsReadQueryKey} from "@/lib/client/react-query/query-options/collections.options";
import {
    postAddMediaToCollection,
    postCopyCollection,
    postCreateCollection,
    postDeleteCollection,
    postRemoveMediaFromCollection,
    postToggleCollectionLike,
    postUpdateCollection
} from "@/lib/server/functions/collections";


const invalidateCollectionDialogQueries = (queryClient: QueryClient) => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["collections", "memberships"] }),
    queryClient.invalidateQueries({ queryKey: ["details", "collections", "community"] }),
]);


export const useCreateCollectionMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postCreateCollection,
        meta: {
            successToastMessage: "New collection created!",
            ...meta,
        },
        onSuccess: () => invalidateCollectionDialogQueries(queryClient),
    });
};


export const useUpdateCollectionMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postUpdateCollection,
        meta: {
            successToastMessage: "Collection updated successfully!",
            ...meta,
        },
    });
};


export const useDeleteCollectionMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteCollection,
        meta: {
            successToastMessage: "Collection deleted successfully!",
            ...meta,
        },
        onSuccess: () => Promise.all([
            queryClient.invalidateQueries({ queryKey: ["collections", "user"] }),
            queryClient.invalidateQueries({ queryKey: ["collections", "community"] }),
            queryClient.invalidateQueries({ queryKey: ["profile-pins"] }),
        ]),
    });
};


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
                    }
                }
            });
        },
    });
};


export const useCopyCollectionMutation = () => {
    return useMutation({
        mutationFn: postCopyCollection,
        meta: { successToastMessage: "Collection copied successfully!" },
    });
};


export const useAddMediaToCollectionMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postAddMediaToCollection,
        meta: { ...meta },
        onSuccess: () => invalidateCollectionDialogQueries(queryClient),
    });
};


export const useRemoveMediaFromCollectionMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postRemoveMediaFromCollection,
        meta: { ...meta },
        onSuccess: () => invalidateCollectionDialogQueries(queryClient),
    });
};
