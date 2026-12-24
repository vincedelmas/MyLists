import {ImportJobStatus} from "@/shared/utils/enums";
import {useConfirm} from "@/client/hooks/use-confirm";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {importJobItemsQueryKey, importJobQueryKey, importJobsQueryKey, UserImportJob} from "@/client/rpc/queries/imports.options";


export const useCreateImportJobMutation = createMutationHook(
    (input: Parameters<typeof rpc.imports.create>[0]) => rpc.imports.create(input),
    {
        invalidation: "none",
        mutationKey: ["imports", "create"],
        invalidateKeys: [importJobsQueryKey],
    },
);


export const useConfirmDeleteImportJob = () => {
    const confirm = useConfirm();
    const queryClient = useQueryClient();

    const deleteMutation = useMutation({
        mutationFn: (input: Parameters<typeof rpc.imports.delete>[0]) => rpc.imports.delete(input),
        meta: { invalidation: "none", successToastMessage: "Import removed." },
        onError: async () => {
            await queryClient.invalidateQueries({ queryKey: importJobsQueryKey });
        },
        onSuccess: async (deletedJob) => {
            queryClient.setQueryData<UserImportJob[]>(
                importJobsQueryKey,
                (jobs) => jobs?.filter((job) => job.jobId !== deletedJob.id),
            );
            await queryClient.cancelQueries({ queryKey: importJobQueryKey(deletedJob.id) });
            queryClient.removeQueries({ queryKey: importJobQueryKey(deletedJob.id), type: "inactive" });
            await queryClient.invalidateQueries({ queryKey: importJobsQueryKey });
        },
    });

    const confirmDelete = (job: Pick<UserImportJob, "jobId" | "status">) => {
        const isQueued = job.status === ImportJobStatus.QUEUED;
        return confirm({
            variant: "destructive",
            confirmLabel: isQueued ? "Cancel Import" : "Delete Report",
            title: isQueued ? "Cancel this queued import?" : "Delete this import report?",
            description: isQueued
                ? "This cancels the import. Any entries already added to your lists stay."
                : "This deletes the import report and its item details. Entries already added to your lists stay.",
            onConfirm: () => deleteMutation.mutateAsync({ id: job.jobId }),
        });
    };

    return { confirmDelete, isPending: deleteMutation.isPending };
};


export const useResolveImportItemMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.imports.resolveItem>[0]) => rpc.imports.resolveItem(input),
        onSuccess: async (result) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: importJobQueryKey(result.jobId) }),
                queryClient.invalidateQueries({ queryKey: importJobItemsQueryKey(result.jobId) }),
                queryClient.invalidateQueries({ queryKey: importJobsQueryKey }),
            ]);
        },
    });
};
