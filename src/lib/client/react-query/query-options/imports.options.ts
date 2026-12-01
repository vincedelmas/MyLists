import {ImportJobStatus} from "@/lib/utils/enums";
import {dateFromUTCInput} from "@/lib/utils/formatting/date";
import {keepPreviousData, queryOptions} from "@tanstack/react-query";
import {isImportJobActive} from "@/lib/client/components/imports/import-formatting";
import {getImportJobIssues, getLatestImportJob} from "@/lib/server/functions/imports";


export const latestImportJobQueryKey = ["imports", "latest"] as const;

export const importJobIssuesQueryKey = (jobId: number) => ["imports", "job", jobId, "issues"] as const;


export type LatestImportJob = NonNullable<Awaited<ReturnType<typeof getLatestImportJob>>>;


export const latestImportJobOptions = () => queryOptions({
    queryKey: latestImportJobQueryKey,
    queryFn: () => getLatestImportJob(),
    staleTime: 5 * 1000,
    refetchInterval: (query) => {
        const job = query.state.data;
        if (!job || !isImportJobActive(job.status)) return false;

        if (job.status === ImportJobStatus.QUEUED && job.nextAttemptAt) {
            const msUntilRetry = dateFromUTCInput(job.nextAttemptAt).getTime() - Date.now();
            if (Number.isFinite(msUntilRetry) && msUntilRetry > 0) {
                return Math.min(Math.max(msUntilRetry + 2_000, 5_000), 30_000);
            }
        }

        return 5_000;
    },
});


export const importJobIssuesOptions = (jobId: number, page = 1, enabled = true, issueCount = 0) => queryOptions({
    queryKey: [...importJobIssuesQueryKey(jobId), page, issueCount] as const,
    queryFn: () => getImportJobIssues({ data: { jobId, page, perPage: 25 } }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 1000,
    enabled,
});
