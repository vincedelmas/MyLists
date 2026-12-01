import {useState} from "react";
import {Trash2} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {ImportJobStatus} from "@/lib/utils/enums";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {formatDateTime} from "@/lib/utils/formatting/date";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {ImportJobProgress} from "@/lib/client/components/imports/ImportJobProgress";
import {ImportStatusBadge} from "@/lib/client/components/imports/ImportStatusBadge";
import {ImportJobIssuesTable} from "@/lib/client/components/imports/ImportJobIssuesTable";
import {useDeleteImportJobMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {formatImportSource, isImportJobActive} from "@/lib/client/components/imports/import-formatting";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {importJobIssuesOptions, type LatestImportJob} from "@/lib/client/react-query/query-options/imports.options";


export function LatestImportCard({ job }: { job: LatestImportJob }) {
    const confirm = useConfirm();
    const deleteMutation = useDeleteImportJobMutation();
    const [issuePage, setIssuePage] = useState(1);

    const issueCount = job.failedCount + job.skippedCount;
    const isTerminal = !isImportJobActive(job.status);

    const isPaused = job.status === ImportJobStatus.QUEUED && Boolean(job.nextAttemptAt);
    const canDelete = isTerminal || job.status === ImportJobStatus.QUEUED;

    const issueQuery = useQuery(importJobIssuesOptions(job.jobId, issuePage, issueCount > 0, issueCount));

    const statusDetail = isPaused
        ? `Paused · Automatic retry after ${formatDateTime(job.nextAttemptAt)}`
        : job.status === ImportJobStatus.PROCESSING
            ? "Processing in the background · You can leave this page"
            : job.status === ImportJobStatus.QUEUED
                ? job.jobsAhead
                    ? `${job.jobsAhead} import${job.jobsAhead > 1 ? "s" : ""} ahead · Runs every 2 min`
                    : "Waiting to start · Runs every 2 min"
                : isTerminal
                    ? `Finished ${formatDateTime(job.finishedAt ?? job.updatedAt)}`
                    : "Validating your file";

    const handleDelete = async () => {
        const isQueued = job.status === ImportJobStatus.QUEUED;
        if (!await confirm({
            variant: "destructive",
            confirmLabel: isQueued ? "Cancel Import" : "Remove Report",
            title: isQueued ? "Cancel this queued import?" : "Remove this import report?",
            description: isQueued
                ? "This cancels the import. Any entries already added to your lists stay."
                : "This clears the import report and its issue details. Entries already added to your lists stay.",
        })) return;

        deleteMutation.mutate({ data: { jobId: job.jobId } });
    };

    return (
        <Card>
            <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                        <span>{isTerminal ? "Last import" : "Current import"} · {formatImportSource(job.source)}</span>
                        <ImportStatusBadge
                            status={job.status}
                            nextAttemptAt={job.nextAttemptAt}
                        />
                    </CardTitle>
                    <CardDescription>
                        {statusDetail}
                    </CardDescription>
                </div>

                {canDelete &&
                    <LoadingButton
                        size="sm"
                        onClick={handleDelete}
                        isLoading={deleteMutation.isPending}
                        icon={<Trash2 data-icon="inline-start"/>}
                        variant={isTerminal ? "destructiveGhost" : "destructive"}
                    >
                        {job.status === ImportJobStatus.QUEUED ? "Cancel" : "Remove"}
                    </LoadingButton>
                }
            </CardHeader>

            <CardContent className="space-y-5">
                <ImportJobProgress
                    job={job}
                    jobId={job.jobId}
                />

                {job.error &&
                    <Alert variant={isPaused ? "default" : "destructive"}>
                        <AlertDescription>
                            {job.error}
                        </AlertDescription>
                    </Alert>
                }

                {issueCount > 0 &&
                    <ImportJobIssuesTable
                        issueQuery={issueQuery}
                        onPageChange={setIssuePage}
                    />
                }
            </CardContent>
        </Card>
    );
}
