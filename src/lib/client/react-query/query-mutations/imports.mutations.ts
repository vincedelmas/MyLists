import {ImportJobStatus} from "@/lib/utils/enums";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {postCreateImportJob, postDeleteImportJob, postResolveImportItem} from "@/lib/server/functions/imports";
import {
    importJobItemsQueryKey,
    importJobQueryKey,
    importJobsQueryKey,
    type UserImportJob,
} from "@/lib/client/react-query/query-options/imports.options";


export const useCreateImportJobMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: ["imports", "create"],
        mutationFn: ({ data }: { data: FormData }) => postCreateImportJob({ data }),
        meta: { invalidation: "none" },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: importJobsQueryKey });
        },
    });
};


export const useConfirmDeleteImportJob = () => {
    const confirm = useConfirm();
    const queryClient = useQueryClient();

    const deleteMutation = useMutation({
        mutationFn: postDeleteImportJob,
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
            onConfirm: () => deleteMutation.mutateAsync({ data: { jobId: job.jobId } }),
        });
    };

    return { confirmDelete, isPending: deleteMutation.isPending };
};


export const useResolveImportItemMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postResolveImportItem,
        onSuccess: async (result) => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: importJobQueryKey(result.jobId) }),
                queryClient.invalidateQueries({ queryKey: importJobItemsQueryKey(result.jobId) }),
                queryClient.invalidateQueries({ queryKey: importJobsQueryKey }),
            ]);
        },
    });
};
