import {useMutation, useQueryClient} from "@tanstack/react-query";
import {postCreateImportJob, postDeleteImportJob} from "@/lib/server/functions/imports";
import {importJobIssuesQueryKey, latestImportJobQueryKey} from "@/lib/client/react-query/query-options/imports.options";


export const useCreateImportJobMutation = () => {
    return useMutation({
        mutationKey: ["imports", "create"],
        mutationFn: ({ data }: { data: FormData }) => postCreateImportJob({ data }),
        meta: { invalidation: "active" },
    });
};


export const useDeleteImportJobMutation = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteImportJob,
        meta: { successToastMessage: "Import removed." },
        onError: async () => {
            await queryClient.invalidateQueries({ queryKey: latestImportJobQueryKey });
        },
        onSuccess: async (deletedJob) => {
            queryClient.removeQueries({ queryKey: importJobIssuesQueryKey(deletedJob.id) });
            await queryClient.invalidateQueries({ queryKey: latestImportJobQueryKey });
        },
    });
};
