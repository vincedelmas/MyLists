import {orpc} from "@/client/rpc/client";
import {useAuth} from "@/client/hooks/use-auth";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/client/utils/achievement-toasts";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useEditMediaMutation = createMutationHook(orpc.media.updateEditableDetails);


export const useResolveExternalMediaMutation = createMutationHook(orpc.media.resolveExternal, { invalidation: "none" });


export const useRefreshMediaMutation = (onSuccess?: () => void) => {
    return useMutation(orpc.media.refreshDetails.mutationOptions({
        meta: {
            invalidation: "active",
            successToastMessage: "Metadata refreshed successfully!",
        },
        onSuccess: () => onSuccess?.(),
    }));
};


export const useCreateBookMutation = () => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation(orpc.media.createBook.mutationOptions({
        meta: {
            noErrorToast: true,
            invalidateKeys: [orpc.search.query.key()],
            successToastMessage: "Book created and added to your list!",
        },
        onSuccess: () => {
            maybeTriggerNightOwl(queryClient, currentUser?.id);
        },
    }));
};
