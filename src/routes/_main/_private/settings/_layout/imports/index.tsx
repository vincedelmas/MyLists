import {clientEnv} from "@/env/client";
import {ImportJobStatus} from "@/lib/utils/enums";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Button} from "@/lib/client/components/ui/button";
import {formatNumber} from "@/lib/utils/formatting/number";
import {formatDateTime} from "@/lib/utils/formatting/date";
import {createFileRoute, Link} from "@tanstack/react-router";
import {Separator} from "@/lib/client/components/ui/separator";
import {ArrowRight, ExternalLink, Trash2} from "lucide-react";
import {RelativeTime} from "@/lib/client/components/general/RelativeTime";
import {formatImportSource, isImportJobActive} from "@/lib/utils/imports";
import {Progress, ProgressLabel} from "@/lib/client/components/ui/progress";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {ImportUploadForm} from "@/lib/client/components/imports/ImportUploadForm";
import {ImportStatusBadge} from "@/lib/client/components/imports/ImportStatusBadge";
import {allUserJobsOptions} from "@/lib/client/react-query/query-options/imports.options";
import {useConfirmDeleteImportJob} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {IMPORT_CONVERTER_ISSUES_URL, IMPORT_CONVERTER_URL, IMPORT_RETENTION_DAYS} from "@/lib/utils/constants";
import {Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";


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
        <div className="flex w-full max-w-3xl flex-col gap-7">
            {activeJob ?
                <Card className="ring-info/40">
                    <CardHeader className="border-b">
                        <CardTitle className="flex flex-wrap items-center gap-2">
                            <h2>Importing from {formatImportSource(activeJob.source)}</h2>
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
                        <CardAction>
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
                        </CardAction>
                    </CardHeader>

                    <CardContent className="space-y-4">
                        <Progress value={activeProgress}>
                            <ProgressLabel>Items processed</ProgressLabel>
                            <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                                {formatNumber(activeJob.processedCount)} / {formatNumber(activeJob.totalCount)} ({activeProgress}%)
                            </span>
                        </Progress>

                        <ImportCountsSummary job={activeJob} highlightAdded={true}/>
                    </CardContent>
                </Card>
                :
                <section className="space-y-4">
                    <SectionHeader
                        title="Import a MyLists JSON file"
                        description="Existing entries stay untouched · Silent import (no activity feed spam). Importing from Letterboxd, IMDb, Goodreads, MyAnimeList, or Steam? Convert your export first."
                        action={
                            <Button
                                size="sm"
                                variant="outline"
                                nativeButton={false}
                                render={<a href={IMPORT_CONVERTER_URL} target="_blank" rel="noopener noreferrer"/>}
                            >
                                Import Converter
                                <ExternalLink data-icon="inline-end"/>
                            </Button>
                        }
                    />

                    <ImportUploadForm/>

                    <p className="text-xs leading-relaxed text-muted-foreground">
                        Conversion issue or unsupported format? Open an issue on the{" "}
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
                        , or post in{" "}
                        <Link to="/features-vote" className="font-medium text-brand hover:underline underline-offset-4">
                            Feature Voting
                        </Link>.
                    </p>
                </section>
            }

            {historyJobs.length > 0 &&
                <>
                    <Separator/>
                    <section className="space-y-4">
                        <SectionHeader
                            title={activeJob ? "Previous imports" : "Recent imports"}
                            description={`Kept for ${IMPORT_RETENTION_DAYS} days · Removing a report never deletes your media.`}
                        />

                        <div className="divide-y rounded-xl border bg-card">
                            {historyJobs.map((job) => (
                                <div
                                    key={job.jobId}
                                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-muted/30"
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

                                        <ImportCountsSummary job={job}/>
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
                </>
            }
        </div>
    );
}


interface ImportCountsSummaryProps {
    highlightAdded?: boolean;
    job: {
        failedCount: number;
        skippedCount: number;
        existingCount: number;
        completedCount: number;
    };
}


function ImportCountsSummary({ job, highlightAdded = false }: ImportCountsSummaryProps) {
    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
            <span className={highlightAdded || job.completedCount > 0 ? "font-medium text-success" : undefined}>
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
    );
}
