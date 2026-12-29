import {orpc} from "@/client/rpc/client";
import {ImportJobStatus} from "@/shared/utils/enums";
import {requestConfirm} from "@/client/hooks/use-confirm";
import type {UserImportJob} from "@/client/rpc/types";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useCreateImportJobMutation = createMutationHook(orpc.imports.create, {
    invalidation: "none",
    invalidateKeys: [orpc.imports.getAll.queryKey()],
});


export const useConfirmDeleteImportJob = () => {
    const queryClient = useQueryClient();

    const deleteMutation = useMutation(orpc.imports.delete.mutationOptions({
        meta: { invalidation: "none", successToastMessage: "Import removed." },
        onError: async () => {
            await queryClient.invalidateQueries({ queryKey: orpc.imports.getAll.queryKey() });
        },
        onSuccess: async (deletedJob) => {
            const jobKey = orpc.imports.getJob.queryKey({ input: { id: deletedJob.id } });
            queryClient.setQueryData(
                orpc.imports.getAll.queryKey(),
                (jobs) => jobs?.filter((job) => job.jobId !== deletedJob.id),
            );
            await queryClient.cancelQueries({ queryKey: jobKey });
            queryClient.removeQueries({ queryKey: jobKey, type: "inactive" });
            await queryClient.invalidateQueries({ queryKey: orpc.imports.getAll.queryKey() });
        },
    }));

    const confirmDelete = (job: Pick<UserImportJob, "jobId" | "status">) => {
        const isQueued = job.status === ImportJobStatus.QUEUED;
        return requestConfirm({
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

    return useMutation(orpc.imports.resolveItem.mutationOptions({
        onSuccess: async (result) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: orpc.imports.getJob.queryKey({ input: { id: result.jobId } }) }),
                queryClient.invalidateQueries({ queryKey: orpc.imports.getItems.key({ input: { jobId: result.jobId } }) }),
                queryClient.invalidateQueries({ queryKey: orpc.imports.getAll.queryKey() }),
            ]);
        },
    }));
};
