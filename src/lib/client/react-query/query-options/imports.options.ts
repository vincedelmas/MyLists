import {queryOptions} from "@tanstack/react-query";
import {ImportJobStatus} from "@/lib/utils/enums";
import {isImportJobActive} from "@/lib/utils/imports";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import type {ImportItemsFilter} from "@/lib/schemas/imports.schema";
import {getAllUserJobs, getImportJob, getImportJobItems, searchImportCandidates} from "@/lib/server/functions/imports";


export const importJobsQueryKey = ["imports", "jobs"] as const;

export const importJobQueryKey = (jobId: number) => ["imports", "job", jobId] as const;

export const importJobItemsQueryKey = (jobId: number) => ["imports", "job", jobId, "items"] as const;


export type UserImportJob = Awaited<ReturnType<typeof getAllUserJobs>>[number];
export type ImportJobItem = Awaited<ReturnType<typeof getImportJobItems>>["items"][number];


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


export const allUserJobsOptions = () => queryOptions({
    queryKey: importJobsQueryKey,
    queryFn: () => getAllUserJobs(),
    staleTime: 5 * 1000,
    refetchInterval: (query) => {
        const activeJob = query.state.data?.find((job) => isImportJobActive(job.status));
        return activeJob ? getImportJobPollInterval(activeJob.status, activeJob.nextAttemptAt) : false;
    },
});


export const importJobOptions = (jobId: number) => queryOptions({
    queryKey: importJobQueryKey(jobId),
    queryFn: () => getImportJob({ data: { jobId } }),
    staleTime: 5 * 1000,
    refetchInterval: (query) => {
        const job = query.state.data;
        return job ? getImportJobPollInterval(job.status, job.nextAttemptAt) : false;
    },
});


export const importJobItemsOptions = (jobId: number, params: { page?: number; perPage?: number; filter?: ImportItemsFilter; search?: string }) => {
    const page = params.page ?? 1;
    const perPage = params.perPage ?? 25;
    const filter = params.filter ?? "issues";
    const search = params.search?.trim() || undefined;

    return queryOptions({
        queryKey: [...importJobItemsQueryKey(jobId), filter, page, perPage, search ?? ""] as const,
        queryFn: () => getImportJobItems({ data: { jobId, page, perPage, filter, search } }),
        staleTime: 5 * 1000,
    });
};


export const importCandidateSearchOptions = (jobId: number, itemId: number, query: string) => {
    const trimmed = query.trim();
    return queryOptions({
        queryKey: ["imports", "candidates", jobId, itemId, trimmed] as const,
        queryFn: () => searchImportCandidates({ data: { jobId, itemId, query: trimmed } }),
        staleTime: 60 * 1000,
        enabled: trimmed.length > 0,
    });
};
