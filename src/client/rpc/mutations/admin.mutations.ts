import {toast} from "@/client/components/ui/toast";
import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import type {AdminAuthorMergeResult, AdminBookMergeResult} from "@/shared/types/admin.types";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {adminArchivedTasksOptions, adminYearRecapReleasesOptions} from "@/client/rpc/queries/admin.options";


export const useAdminImpersonateUserMutation = createMutationHook(
    (input: Parameters<typeof rpc.admin.impersonateUser>[0]) => rpc.admin.impersonateUser(input),
    { invalidation: "none" },
);


export const useAdminDeleteTaskMutation = createMutationHook(
    (input: Parameters<typeof rpc.admin.deleteArchivedTask>[0]) => rpc.admin.deleteArchivedTask(input),
    { invalidation: "active" },
);


export const useAdminUpdateYearRecapReleaseMutation = createMutationHook(
    (input: Parameters<typeof rpc.admin.updateYearRecapRelease>[0]) => rpc.admin.updateYearRecapRelease(input),
    {
        successToastMessage: "Year recap release updated.",
        invalidateKeys: [adminYearRecapReleasesOptions.queryKey],
    },
);


export const useAdminDismissBookCurationSuggestionMutation = createMutationHook(
    (input: Parameters<typeof rpc.admin.dismissBookCurationSuggestion>[0]) => rpc.admin.dismissBookCurationSuggestion(input),
    {
        successToastMessage: "Suggestion dismissed.",
        invalidateKeys: [["admin", "book-curation"]],
    },
);


export const useAdminUpdateUserMutation = () => {
    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.admin.updateUser>[0]) => rpc.admin.updateUser(input),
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
    });
};


export const useAdminTriggerTaskMutation = (meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.admin.triggerTask>[0]) => rpc.admin.triggerTask(input),
        meta: { ...meta },
        onSuccess: (_data, { taskName }) => {
            toast.add({ title: `Task ${taskName} completed`, type: "success" });
        },
        onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: adminArchivedTasksOptions.queryKey });
        },
    });
};


export const useAdminUpdateMediaCoverMutation = (onSuccess?: () => void) => {
    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.admin.updateMediaCover>[0]) => rpc.admin.updateMediaCover(input),
        meta: {
            noErrorToast: true,
            invalidation: "active",
            successToastMessage: "Cover saved.",
        },
        onSuccess: () => onSuccess?.(),
    });
};


export const useAdminMergeBooksMutation = (onSuccess?: (result: AdminBookMergeResult) => void) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.admin.mergeBooks>[0]) => rpc.admin.mergeBooks(input),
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
            await queryClient.invalidateQueries({ queryKey: ["admin", "book-curation"] });
        },
    });
};


export const useAdminMergeAuthorsMutation = (onSuccess?: (result: AdminAuthorMergeResult) => void) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.admin.mergeAuthors>[0]) => rpc.admin.mergeAuthors(input),
        onSuccess: async (result) => {
            const variantLabel = `${result.mergedAuthorCount} ${result.mergedAuthorCount === 1 ? "variant" : "variants"}`;
            const bookLabel = `${result.updatedBooksCount} ${result.updatedBooksCount === 1 ? "book" : "books"}`;

            toast.add({
                type: "success",
                title: `Merged ${variantLabel} into "${result.targetName}"`,
                description: `Updated author records across ${bookLabel}.`,
            });

            onSuccess?.(result);
            await queryClient.invalidateQueries({ queryKey: ["admin", "book-curation"] });
        },
    });
};
