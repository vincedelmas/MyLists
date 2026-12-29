import {useAuth} from "@/client/hooks/use-auth";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/client/utils/achievement-toasts";
import {orpc, rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useEditMediaMutation = createMutationHook(rpc.media.updateEditableDetails);


export const useResolveExternalMediaMutation = createMutationHook(
    rpc.media.resolveExternal,
    { invalidation: "none" },
);


export const useRefreshMediaMutation = (onSuccess?: () => void) => {
    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.media.refreshDetails>[0]) => rpc.media.refreshDetails(input),
        meta: {
            invalidation: "active",
            successToastMessage: "Metadata refreshed successfully!",
        },
        onSuccess: () => onSuccess?.(),
    });
};


export const useCreateBookMutation = () => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.media.createBook>[0]) => rpc.media.createBook(input),
        meta: {
            noErrorToast: true,
            successToastMessage: "Book created and added to your list!",
        },
        onSuccess: () => {
            maybeTriggerNightOwl(queryClient, currentUser?.id);
            return queryClient.invalidateQueries({ queryKey: orpc.search.query.key() });
        },
    });
};
