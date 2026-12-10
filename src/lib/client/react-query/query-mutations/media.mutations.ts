import {useAuth} from "@/lib/client/hooks/use-auth";
import {postCreateBook} from "@/lib/server/functions/books";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/lib/client/achievements/achievement-toasts";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {postEditMediaDetails, refreshMediaDetails, resolveExternalMedia} from "@/lib/server/functions/media-details";


export const useEditMediaMutation = createMutationHook(postEditMediaDetails);


export const useResolveExternalMediaMutation = createMutationHook(resolveExternalMedia, { invalidation: "none" });


export const useRefreshMediaMutation = (onSuccess?: () => void) => {
    return useMutation({
        mutationFn: refreshMediaDetails,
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
        mutationFn: postCreateBook,
        meta: {
            noErrorToast: true,
            successToastMessage: "Book created and added to your list!",
        },
        onSuccess: () => {
            maybeTriggerNightOwl(queryClient, currentUser?.id);
            return queryClient.invalidateQueries({ queryKey: ["navSearch"] });
        },
    });
};
