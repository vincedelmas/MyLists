import {useAuth} from "@/lib/client/hooks/use-auth";
import {postCreateBook} from "@/lib/server/functions/books";
import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/lib/client/achievements/achievement-toasts";
import {postEditMediaDetails, refreshMediaDetails, resolveExternalMedia} from "@/lib/server/functions/media-details";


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


export const useEditMediaMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postEditMediaDetails,
        meta: { ...meta },
    });
};


export const useResolveExternalMediaMutation = () => {
    return useMutation({
        mutationFn: resolveExternalMedia,
        meta: { invalidation: "none" },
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
