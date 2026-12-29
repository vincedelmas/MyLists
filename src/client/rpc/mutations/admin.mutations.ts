import {orpc} from "@/client/rpc/client";
import {toast} from "@/client/components/ui/toast";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {type MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import type {AdminAuthorMergeResult, AdminBookMergeResult} from "@/client/rpc/types";


export const useAdminImpersonateUserMutation = createMutationHook(orpc.admin.impersonateUser, { invalidation: "none" });


export const useAdminDeleteTaskMutation = createMutationHook(orpc.admin.deleteArchivedTask, { invalidation: "active" });


export const useAdminUpdateYearRecapReleaseMutation = createMutationHook(orpc.admin.updateYearRecapRelease, {
    successToastMessage: "Year recap release updated.",
    invalidateKeys: [orpc.admin.getYearRecapReleases.queryKey()],
});


export const useAdminDismissBookCurationSuggestionMutation = createMutationHook(orpc.admin.dismissBookCurationSuggestion, {
    successToastMessage: "Suggestion dismissed.",
    invalidateKeys: [orpc.admin.getBookCurationInbox.key()],
});


export const useAdminUpdateUserMutation = () => {
    return useMutation(orpc.admin.updateUser.mutationOptions({
        meta: { invalidation: "active" },
        onSuccess: (_data, variables) => {
            if (variables.userId) {
                if (variables.payload.deleteUser) {
                    toast.add({ title: "User deleted successfully", type: "success" });
                }
                else {
                    toast.add({ title: "User updated successfully", type: "success" });
                }
            }
            else {
                toast.add({ title: "Global flag updated successfully", type: "success" });
            }
        },
    }));
};


export const useAdminTriggerTaskMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation(orpc.admin.triggerTask.mutationOptions({
        meta: { ...meta },
        onSuccess: (_data, { taskName }) => {
            toast.add({ title: `Task ${taskName} completed`, type: "success" });
        },
        onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: orpc.admin.getArchivedTasks.queryKey() });
        },
    }));
};


export const useAdminUpdateMediaCoverMutation = (onSuccess?: () => void) => {
    return useMutation(orpc.admin.updateMediaCover.mutationOptions({
        meta: {
            noErrorToast: true,
            invalidation: "active",
            successToastMessage: "Cover saved.",
        },
        onSuccess: () => onSuccess?.(),
    }));
};


export const useAdminMergeBooksMutation = (onSuccess?: (result: AdminBookMergeResult) => void) => {
    const queryClient = useQueryClient();

    return useMutation(orpc.admin.mergeBooks.mutationOptions({
        onSuccess: async (result) => {
            const movedLabel = `${result.movedListEntries} user ${result.movedListEntries === 1 ? "entry" : "entries"} moved`;

            const dupLabel = result.duplicateListEntriesRemoved > 0
                ? `, ${result.duplicateListEntriesRemoved} overlapping ${result.duplicateListEntriesRemoved === 1 ? "entry" : "entries"} deduplicated`
                : "";

            toast.add({
                type: "success",
                description: `${movedLabel}${dupLabel}.`,
                title: `Merged ${result.mergedBookCount} ${result.mergedBookCount === 1 ? "book" : "books"} into #${result.targetBookId}`,
            });

            // Clear selected sources before refreshing so the merge preview doesn't re-query deleted IDs.
            onSuccess?.(result);
            await queryClient.invalidateQueries({ queryKey: orpc.admin.getBookCurationInbox.key() });
        },
    }));
};


export const useAdminMergeAuthorsMutation = (onSuccess?: (result: AdminAuthorMergeResult) => void) => {
    const queryClient = useQueryClient();

    return useMutation(orpc.admin.mergeAuthors.mutationOptions({
        onSuccess: async (result) => {
            const variantLabel = `${result.mergedAuthorCount} ${result.mergedAuthorCount === 1 ? "variant" : "variants"}`;
            const bookLabel = `${result.updatedBooksCount} ${result.updatedBooksCount === 1 ? "book" : "books"}`;

            toast.add({
                type: "success",
                title: `Merged ${variantLabel} into "${result.targetName}"`,
                description: `Updated author records across ${bookLabel}.`,
            });

            onSuccess?.(result);
            await queryClient.invalidateQueries({ queryKey: orpc.admin.getBookCurationInbox.key() });
        },
    }));
};
