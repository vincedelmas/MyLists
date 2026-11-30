import {Trash2} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {ImportJobStatus} from "@/lib/utils/enums";
import {useNavigate} from "@tanstack/react-router";
import {Badge} from "@/lib/client/components/ui/badge";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {formatDateTime} from "@/lib/utils/formatting/date";
import type {ImportSearch} from "@/lib/schemas/imports.schema";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {ImportJobProgress} from "@/lib/client/components/imports/ImportJobProgress";
import {ImportStatusBadge} from "@/lib/client/components/imports/ImportStatusBadge";
import {ImportJobIssuesTable} from "@/lib/client/components/imports/ImportJobIssuesTable";
import {importJobIssuesOptions, importJobOptions} from "@/lib/client/react-query/query-options";
import {useDeleteImportJobMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {formatImportSource, isImportJobActive} from "@/lib/client/components/imports/import-formatting";


interface SelectedImportJobProps {
    page: number;
    jobId: number;
    onDeleted: () => void;
}


export function SelectedImportJob({ jobId, page, onDeleted }: SelectedImportJobProps) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const deleteMutation = useDeleteImportJobMutation(jobId);

    const isDeleted = deleteMutation.isSuccess;
    const { data: job, isLoading, isError } = useQuery(importJobOptions(jobId, !isDeleted));

    const issueCount = (job?.failedCount ?? 0) + (job?.skippedCount ?? 0);
    const issueQuery = useQuery(importJobIssuesOptions(jobId, { page, perPage: 25 }, !!job && issueCount > 0 && !isDeleted, issueCount));

    if (isLoading || isDeleted) {
        return (
            <div className="rounded-xl border bg-muted/20 p-5 text-sm text-muted-foreground">
                <Spinner/>
            </div>
        );
    }

    if (isError || !job) {
        return (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
                This import job could not be loaded.
            </div>
        );
    }

    const isTerminal = !isImportJobActive(job.status);
    const isPaused = job.status === ImportJobStatus.QUEUED && Boolean(job.nextAttemptAt);

    const statusDetail = isPaused
        ? `Paused · Automatic retry after ${formatDateTime(job.nextAttemptAt)}`
        : job.status === ImportJobStatus.PROCESSING
            ? "Currently processing"
            : job.status === ImportJobStatus.QUEUED
                ? job.jobsAhead
                    ? `${job.jobsAhead} job${job.jobsAhead > 1 ? "s" : ""} ahead`
                    : "Next in queue, waiting to start"
                : isTerminal
                    ? `Finished ${formatDateTime(job.finishedAt ?? job.updatedAt)}`
                    : "Validating your file";

    const handleDelete = async () => {
        if (!await confirm({
            variant: "destructive",
            confirmLabel: "Delete Job",
            title: "Delete this import job?",
            description: "This removes the import and its item details. Entries already added to your lists will stay. " +
                "Imports that are processing cannot be deleted.",
        })) return;

        deleteMutation.mutate({ data: { jobId } }, {
            onSuccess: () => {
                onDeleted();
            },
        });
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-4">
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">
                            Job #{jobId}
                        </p>
                        <Badge variant="outline">
                            {formatImportSource(job.source)}
                        </Badge>
                        <ImportStatusBadge
                            status={job.status}
                            nextAttemptAt={job.nextAttemptAt}
                        />
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Submitted {formatDateTime(job.createdAt)} · {statusDetail}
                        {!isTerminal && !isPaused && " · Updates automatically"}
                    </p>
                </div>

                {(isTerminal || job.status === ImportJobStatus.QUEUED) &&
                    <LoadingButton
                        size="sm"
                        variant="destructive"
                        onClick={handleDelete}
                        isLoading={deleteMutation.isPending}
                        icon={<Trash2 data-icon="inline-start"/>}
                    >
                        Delete
                    </LoadingButton>
                }
            </div>

            <ImportJobProgress
                job={job}
                jobId={jobId}
            />

            {job.error &&
                <Alert variant={isPaused ? "default" : "destructive"}>
                    <AlertDescription>
                        {job.error}
                    </AlertDescription>
                </Alert>
            }

            {issueCount > 0 ?
                <ImportJobIssuesTable
                    issueQuery={issueQuery}
                    onPageChange={nextPage => {
                        void navigate({
                            to: ".", search: (prev: ImportSearch) => ({
                                ...prev, page: nextPage, jobId,
                            }), resetScroll: false
                        });
                    }}
                />
                :
                !job.error &&
                <div className="rounded-xl border bg-muted/20 p-5 text-sm text-muted-foreground">
                    {isTerminal ? "No skipped or failed items for this import." : "No item issues reported so far."}
                </div>
            }
        </div>
    );
}
