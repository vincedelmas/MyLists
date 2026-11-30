import {Pagination} from "@/lib/schemas";
import {keepPreviousData, queryOptions} from "@tanstack/react-query";
import {getAllUserJobs, getImportJob, getImportJobIssues} from "@/lib/server/functions/imports";
import {getImportJobPollInterval, isImportJobActive} from "@/lib/client/components/imports/import-formatting";


export const importJobsQueryKey = ["imports", "jobs"] as const;

export const importJobQueryKey = (jobId: number) => ["imports", "job", jobId] as const;

export const importJobIssuesQueryKey = (jobId: number) => ["imports", "job", jobId, "issues"] as const;


export const allUserJobsOptions = (enabled = true) => queryOptions({
    queryKey: importJobsQueryKey,
    queryFn: () => getAllUserJobs(),
    staleTime: 5 * 1000,
    enabled,
    refetchInterval: (query) => {
        const activeJob = query.state.data?.find((job) => isImportJobActive(job.status));
        if (!activeJob) return false;
        return getImportJobPollInterval(activeJob.status, activeJob.nextAttemptAt);
    },
});


export const importJobOptions = (jobId: number, enabled = true) => queryOptions({
    queryKey: importJobQueryKey(jobId),
    queryFn: () => getImportJob({ data: { jobId } }),
    staleTime: 5 * 1000,
    enabled,
    refetchInterval: (query) => {
        const job = query.state.data;
        if (!job) return false;
        return getImportJobPollInterval(job.status, job.nextAttemptAt);
    },
});


export const importJobIssuesOptions = (jobId: number, pagination: Pagination = { page: 1, perPage: 25 }, enabled = true, issueCount?: number) => queryOptions({
    queryKey: [...importJobIssuesQueryKey(jobId), pagination.page ?? 1, pagination.perPage ?? 25, issueCount ?? 0] as const,
    queryFn: () => getImportJobIssues({
        data: {
            jobId,
            page: pagination.page ?? 1,
            perPage: pagination.perPage ?? 25,
        },
    }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 1000,
    enabled,
});
