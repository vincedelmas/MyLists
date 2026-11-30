import {Pagination} from "@/lib/schemas";
import {ImportJobStatus} from "@/lib/utils/enums";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import {keepPreviousData, queryOptions} from "@tanstack/react-query";
import {isImportJobActive} from "@/lib/client/components/imports/import-formatting";
import {getAllUserJobs, getImportJob, getImportJobIssues} from "@/lib/server/functions/imports";


export const importJobsQueryKey = ["imports", "jobs"] as const;

export const importJobQueryKey = (jobId: number) => ["imports", "job", jobId] as const;

export const importJobIssuesQueryKey = (jobId: number) => ["imports", "job", jobId, "issues"] as const;


const getImportJobPollInterval = (status: string, nextAttemptAt: string | null): number | false => {
    if (!isImportJobActive(status)) return false;

    if (status === ImportJobStatus.QUEUED && nextAttemptAt) {
        const msUntilRetry = dateFromUTCInput(nextAttemptAt).getTime() - Date.now();
        if (Number.isFinite(msUntilRetry) && msUntilRetry > 0) {
            return Math.min(Math.max(msUntilRetry + 2_000, 5_000), 30_000);
        }
    }

    return 5_000;
};


export const allUserJobsOptions = (enabled = true) => queryOptions({
    queryKey: importJobsQueryKey,
    queryFn: () => getAllUserJobs(),
    staleTime: 5 * 1000,
    enabled,
    refetchInterval: (query) => {
        const activeJob = query.state.data?.find((job) => isImportJobActive(job.status));
        return activeJob ? getImportJobPollInterval(activeJob.status, activeJob.nextAttemptAt) : false;
    },
});


export const importJobOptions = (jobId: number, enabled = true) => queryOptions({
    queryKey: importJobQueryKey(jobId),
    queryFn: () => getImportJob({ data: { jobId } }),
    staleTime: 5 * 1000,
    enabled,
    refetchInterval: (query) => {
        const job = query.state.data;
        return job ? getImportJobPollInterval(job.status, job.nextAttemptAt) : false;
    },
});


export const importJobIssuesOptions = (
    jobId: number,
    pagination: Pagination = { page: 1, perPage: 25 },
    enabled = true,
    issueCount?: number,
) => queryOptions({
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
