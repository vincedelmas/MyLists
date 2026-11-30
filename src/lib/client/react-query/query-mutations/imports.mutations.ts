import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import {type getAllUserJobs, postCreateImportJob, postDeleteImportJob} from "@/lib/server/functions/imports";
import {importJobIssuesQueryKey, importJobQueryKey, importJobsQueryKey} from "@/lib/client/react-query/query-options/imports.options";


export const useCreateImportJobMutation = () => {
    return useMutation({
        mutationKey: ["imports", "create"],
        mutationFn: ({ data }: { data: FormData }) => postCreateImportJob({ data }),
        meta: { invalidation: "active" },
    });
};


export const useDeleteImportJobMutation = (jobId: number, meta?: MutationMeta) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteImportJob,
        meta: {
            successToastMessage: "Import job deleted.",
            ...meta,
        },
        onError: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: importJobQueryKey(jobId) }),
                queryClient.invalidateQueries({ queryKey: importJobsQueryKey }),
            ]);
        },
        onSuccess: async () => {
            queryClient.setQueryData<Awaited<ReturnType<typeof getAllUserJobs>>>(
                importJobsQueryKey,
                (jobs) => jobs?.filter((job) => job.id !== jobId),
            );
            await queryClient.cancelQueries({ queryKey: importJobQueryKey(jobId) });
            queryClient.removeQueries({ queryKey: importJobIssuesQueryKey(jobId) });
            queryClient.removeQueries({ queryKey: importJobQueryKey(jobId), exact: true });
            await queryClient.invalidateQueries({ queryKey: importJobsQueryKey });
        },
    });
};
