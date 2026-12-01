import {toast} from "@/lib/client/components/ui/toast";
import type {AdminAuthorMergeResult, AdminBookMergeResult} from "@/lib/types/admin.types";
import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import {adminArchivedTasksOptions, adminYearRecapReleasesOptions} from "@/lib/client/react-query/query-options/admin.options";
import {
    postAdminApproveBookCoverSuggestion,
    postAdminDeleteArchivedTask,
    postAdminDismissBookCurationSuggestion,
    postAdminMergeAuthors,
    postAdminMergeBooks,
    postAdminTriggerTask,
    postAdminUpdateUser,
    postAdminUpdateYearRecapRelease,
    postAdminUpdateMediaCover,
    postImpersonateUser,
} from "@/lib/server/functions/admin";


export const useAdminImpersonateUserMutation = () => {
    return useMutation({
        mutationFn: postImpersonateUser,
        meta: { invalidation: "none" },
    });
};


export const useAdminUpdateMediaCoverMutation = (onSuccess?: () => void) => {
    return useMutation({
        mutationFn: postAdminUpdateMediaCover,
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
        mutationFn: postAdminMergeBooks,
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
        mutationFn: postAdminMergeAuthors,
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


export const useAdminApproveBookCoverSuggestionMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postAdminApproveBookCoverSuggestion,
        meta: { successToastMessage: "Cover saved." },
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ["admin", "book-curation"] }),
                queryClient.invalidateQueries({ queryKey: ["admin", "missing-covers"] }),
            ]);
        },
    });
};


export const useAdminDismissBookCurationSuggestionMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postAdminDismissBookCurationSuggestion,
        meta: { successToastMessage: "Suggestion dismissed." },
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "book-curation"] }),
    });
};


export const useAdminUpdateYearRecapReleaseMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postAdminUpdateYearRecapRelease,
        meta: {
            successToastMessage: "Year recap release updated.",
        },
        onSuccess: () => queryClient.invalidateQueries({ queryKey: adminYearRecapReleasesOptions.queryKey }),
    });
};


export const useAdminUpdateUserMutation = () => {
    return useMutation({
        mutationFn: postAdminUpdateUser,
        meta: { invalidation: "active" },
        onSuccess: (_data, variables) => {
            if (variables.data.userId) {
                if (variables.data.payload.deleteUser) {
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
        mutationFn: postAdminTriggerTask,
        meta: { ...meta },
        onSuccess: (_data, { data: { taskName } }) => {
            toast.add({ title: `Task ${taskName} completed`, type: "success" });
        },
        onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: adminArchivedTasksOptions.queryKey });
        },
    });
};


export const useAdminDeleteTaskMutation = () => {
    return useMutation({
        mutationFn: postAdminDeleteArchivedTask,
        meta: { invalidation: "active" },
    });
};
