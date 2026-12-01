import {clientEnv} from "@/env/client";
import {ImportJobStatus} from "@/lib/utils/enums";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Button} from "@/lib/client/components/ui/button";
import {formatNumber} from "@/lib/utils/formatting/number";
import {formatDateTime} from "@/lib/utils/formatting/date";
import {createFileRoute, Link} from "@tanstack/react-router";
import {RelativeTime} from "@/lib/client/components/general/RelativeTime";
import {formatImportSource, isImportJobActive} from "@/lib/utils/imports";
import {Progress, ProgressLabel} from "@/lib/client/components/ui/progress";
import {ArrowRight, ArrowRightLeft, ExternalLink, Trash2} from "lucide-react";
import {ImportUploadForm} from "@/lib/client/components/imports/ImportUploadForm";
import {ImportStatusBadge} from "@/lib/client/components/imports/ImportStatusBadge";
import {allUserJobsOptions} from "@/lib/client/react-query/query-options/imports.options";
import {useConfirmDeleteImportJob} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {IMPORT_CONVERTER_ISSUES_URL, IMPORT_CONVERTER_URL, IMPORT_RETENTION_DAYS} from "@/lib/utils/constants";


export const Route = createFileRoute("/_main/_private/settings/_layout/imports/")({
    loader: ({ context }) => {
        return context.queryClient.query({ ...allUserJobsOptions(), staleTime: "static" });
    },
    component: SettingsImportsPage,
});


function SettingsImportsPage() {
    const { data: jobs } = useSuspenseQuery(allUserJobsOptions());
    const { confirmDelete, isPending: isDeleting } = useConfirmDeleteImportJob();

    const activeJob = jobs.find((job) => isImportJobActive(job.status));
    const historyJobs = jobs.filter((job) => job.jobId !== activeJob?.jobId);

    const activeProgress = activeJob && activeJob.totalCount > 0
        ? Math.round((activeJob.processedCount / activeJob.totalCount) * 100)
        : 0;

    return (
        <div className="flex flex-col gap-6">
            <div className="space-y-2.5 rounded-xl border bg-muted/25 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm">
                        <ArrowRightLeft className="size-4 shrink-0 text-brand"/>
                        <span className="text-muted-foreground">
                            Importing from Letterboxd, IMDb, Goodreads, MyAnimeList, Steam, or others?
                        </span>
                    </div>
                    <Button
                        size="sm"
                        variant="outline"
                        nativeButton={false}
                        className="shrink-0"
                        render={<a href={IMPORT_CONVERTER_URL} target="_blank" rel="noopener noreferrer"/>}
                    >
                        Open Import Converter
                        <ExternalLink data-icon="inline-end"/>
                    </Button>
                </div>

                <p className="border-t pt-2.5 text-xs leading-relaxed text-muted-foreground">
                    Ran into a bug or an export format didn&apos;t convert properly? Open an issue on the{" "}
                    <a
                        target="_blank"
                        rel="noopener noreferrer"
                        href={IMPORT_CONVERTER_ISSUES_URL}
                        className="font-medium text-brand hover:underline underline-offset-4"
                    >
                        Import Converter GitHub
                    </a>
                    {clientEnv.VITE_CONTACT_MAIL &&
                        <>
                            ,{" "}
                            <a
                                href={`mailto:${clientEnv.VITE_CONTACT_MAIL}`}
                                className="font-medium text-brand hover:underline underline-offset-4"
                            >
                                send me an email
                            </a>
                        </>
                    }
                    , or post it in{" "}
                    <Link to="/features-vote" className="font-medium text-brand hover:underline underline-offset-4">
                        Feature Voting
                    </Link>{" "}
                    (not really a feature, but I&apos;ll see it fast).
                </p>
            </div>

            {activeJob ?
                <Card className="border-info/40">
                    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                                <span>Importing from {formatImportSource(activeJob.source)}</span>
                                <ImportStatusBadge
                                    status={activeJob.status}
                                    nextAttemptAt={activeJob.nextAttemptAt}
                                />
                            </CardTitle>
                            <CardDescription>
                                {activeJob.status === ImportJobStatus.QUEUED && activeJob.nextAttemptAt
                                    ? `Paused · Automatic retry after ${formatDateTime(activeJob.nextAttemptAt)}`
                                    : activeJob.status === ImportJobStatus.QUEUED
                                        ? activeJob.jobsAhead
                                            ? `${activeJob.jobsAhead} import${activeJob.jobsAhead > 1 ? "s" : ""} ahead · Runs in the background every 2 min`
                                            : "Waiting to start · Runs in the background every 2 min"
                                        : "Running in the background — you can safely leave this page. Only one import runs at a time."
                                }
                            </CardDescription>
                        </div>

                        <div className="flex items-center gap-2">
                            <Button
                                size="sm"
                                variant="outline"
                                nativeButton={false}
                                render={<Link to="/settings/imports/$jobId" params={{ jobId: activeJob.jobId }}/>}
                            >
                                View live report
                                <ArrowRight data-icon="inline-end"/>
                            </Button>
                            {activeJob.status === ImportJobStatus.QUEUED &&
                                <Button
                                    size="sm"
                                    variant="destructive"
                                    disabled={isDeleting}
                                    onClick={() => void confirmDelete(activeJob)}
                                >
                                    <Trash2 data-icon="inline-start"/>
                                    Cancel
                                </Button>
                            }
                        </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        <Progress value={activeProgress}>
                            <ProgressLabel>Items processed</ProgressLabel>
                            <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                                {formatNumber(activeJob.processedCount)} / {formatNumber(activeJob.totalCount)} ({activeProgress}%)
                            </span>
                        </Progress>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                            <span className="font-medium text-success">
                                {formatNumber(activeJob.completedCount)} added
                            </span>
                            <span className="text-muted-foreground">
                                {formatNumber(activeJob.existingCount)} already in list
                            </span>
                            {activeJob.skippedCount > 0 &&
                                <span className="text-warning">
                                    {formatNumber(activeJob.skippedCount)} unmatched
                                </span>
                            }
                            {activeJob.failedCount > 0 &&
                                <span className="text-destructive">
                                    {formatNumber(activeJob.failedCount)} failed
                                </span>
                            }
                        </div>
                    </CardContent>
                </Card>
                :
                <section className="space-y-3">
                    <div>
                        <h3 className="text-sm font-semibold">
                            Import a MyLists JSON file
                        </h3>
                        <p className="text-xs text-muted-foreground">
                            Existing entries stay untouched · Silent import (no activity feed spam)
                        </p>
                    </div>
                    <ImportUploadForm/>
                </section>
            }

            {historyJobs.length > 0 &&
                <section className="space-y-3">
                    <div>
                        <h3 className="text-sm font-semibold">
                            {activeJob ? "Previous imports" : "Recent imports"}
                        </h3>
                        <span className="text-xs text-muted-foreground">
                            Kept for {IMPORT_RETENTION_DAYS} days · Removing a report never deletes your media
                        </span>
                    </div>

                    <div className="divide-y rounded-xl border bg-card">
                        {historyJobs.map((job) => (
                            <div
                                key={job.jobId}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-muted/30"
                            >
                                <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-semibold">
                                            {formatImportSource(job.source)}
                                        </span>
                                        <ImportStatusBadge
                                            status={job.status}
                                            nextAttemptAt={job.nextAttemptAt}
                                            reviewCount={job.skippedCount + job.failedCount}
                                        />
                                        <RelativeTime
                                            date={job.finishedAt ?? job.updatedAt}
                                            className="text-xs text-muted-foreground"
                                        />
                                    </div>

                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
                                        <span className={job.completedCount > 0 ? "text-success" : undefined}>
                                            {formatNumber(job.completedCount)} added
                                        </span>
                                        <span>· {formatNumber(job.existingCount)} already in list</span>
                                        {job.skippedCount > 0 &&
                                            <span className="text-warning">
                                                · {formatNumber(job.skippedCount)} unmatched
                                            </span>
                                        }
                                        {job.failedCount > 0 &&
                                            <span className="text-destructive">
                                                · {formatNumber(job.failedCount)} failed
                                            </span>
                                        }
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        nativeButton={false}
                                        render={<Link to="/settings/imports/$jobId" params={{ jobId: job.jobId }}/>}
                                    >
                                        Open report
                                        <ArrowRight data-icon="inline-end"/>
                                    </Button>
                                    <Button
                                        size="icon-sm"
                                        disabled={isDeleting}
                                        variant="destructiveGhost"
                                        aria-label="Delete import report"
                                        onClick={() => void confirmDelete(job)}
                                    >
                                        <Trash2/>
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            }
        </div>
    );
}
