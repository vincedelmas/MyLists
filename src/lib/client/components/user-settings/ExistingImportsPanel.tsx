import {Upload} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {formatDate} from "@/lib/utils/formatting/date";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {useNavigate, useSearch} from "@tanstack/react-router";
import type {ImportSearch} from "@/lib/schemas/imports.schema";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {allUserJobsOptions} from "@/lib/client/react-query/query-options";
import {SelectedImportJob} from "@/lib/client/components/user-settings/SelectedImportJob";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {formatImportJobStatus, formatImportSource, isImportJobActive} from "@/lib/client/components/imports/import-formatting";


interface ImportJobListItem {
    id: number;
    source: string;
    status: string;
    updatedAt: string;
    failedCount: number;
    skippedCount: number;
    finishedAt: string | null;
    nextAttemptAt: string | null;
}


const formatImportLabel = (job: ImportJobListItem) => {
    const issueCount = job.failedCount + job.skippedCount;
    const issueLabel = issueCount > 0 ? ` · ${issueCount} issue${issueCount > 1 ? "s" : ""}` : "";

    return `#${job.id} · ${formatImportSource(job.source)} · ${formatImportJobStatus(job.status, job.nextAttemptAt)} · ${formatDate(job.finishedAt ?? job.updatedAt)}${issueLabel}`;
};


export function ExistingImportsPanel() {
    const navigate = useNavigate();
    const search = useSearch({ from: "/_main/_private/settings/_layout/imports" });
    const { data: importJobs = [], isLoading, isError } = useQuery(allUserJobsOptions());
    const defaultJob = importJobs.find((job) => isImportJobActive(job.status)) ?? importJobs[0];

    const activeJobId = search.jobId ?? defaultJob?.id;
    const selectedValue = activeJobId ? String(activeJobId) : undefined;
    const selectedJob = importJobs.find((job) => job.id === activeJobId);

    const selectPlaceholder = isLoading
        ? "Loading imports..."
        : importJobs.length === 0
            ? "No imports yet" : "Select import job";

    const selectedJobLabel = selectedJob
        ? formatImportLabel(selectedJob)
        : activeJobId ? `Job #${activeJobId}` : undefined;

    const importJobItems = importJobs.map((job) => ({ label: formatImportLabel(job), value: String(job.id) }));

    const handleJobDelete = () => {
        void navigate({
            to: ".",
            resetScroll: false,
            search: (prev: ImportSearch) => ({ ...prev, page: 1, jobId: undefined }),
        });
    };

    const handleJobChange = (jobId: string | null) => {
        if (jobId === null) return;
        void navigate({
            to: ".",
            resetScroll: false,
            search: (prev: ImportSearch) => ({ ...prev, page: 1, jobId: Number(jobId) }),
        });
    };

    return (
        <section className="space-y-4">
            <div>
                <h2 className="text-xl font-bold">
                    Imports
                </h2>
                <p className="text-sm text-muted-foreground">
                    Check queued, paused, running, and completed imports.
                </p>
            </div>

            <Card>
                <CardHeader className="gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(240px,360px)] sm:items-end">
                    <div>
                        <CardTitle>Import review</CardTitle>
                        <CardDescription>
                            Select a job to display its summary and unresolved items.
                        </CardDescription>
                    </div>

                    <Select value={selectedValue} items={importJobItems} onValueChange={handleJobChange}>
                        <SelectTrigger className="w-full">
                            <SelectValue placeholder={selectPlaceholder}>
                                {selectedJobLabel}
                            </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                            {isLoading ?
                                <Spinner className="mx-auto size-5"/>
                                : isError ?
                                    <div className="px-2 py-1.5 text-sm text-destructive">
                                        Imports could not be loaded.
                                    </div>
                                    : importJobs.length === 0 ?
                                        <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                            No imports yet.
                                        </div>
                                        :
                                        <SelectGroup>
                                            {importJobItems.map((item) =>
                                                <SelectItem key={item.value} value={item.value}>
                                                    {item.label}
                                                </SelectItem>
                                            )}
                                        </SelectGroup>
                            }
                        </SelectContent>
                    </Select>
                </CardHeader>
                <CardContent>
                    {!activeJobId ?
                        isLoading ?
                            <div className="rounded-xl border bg-muted/20 p-5 text-sm text-muted-foreground">
                                <Spinner/>
                            </div>
                            : isError ?
                                <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-5 text-sm text-destructive">
                                    Imports could not be loaded.
                                </div>
                                :
                                <EmptyState
                                    icon={Upload}
                                    iconSize={40}
                                    className="py-10"
                                    message="No imports yet. Upload a MyLists JSON file above to get started."
                                />
                        :
                        <SelectedImportJob
                            key={activeJobId}
                            jobId={activeJobId}
                            page={search.page ?? 1}
                            onDeleted={handleJobDelete}
                        />
                    }
                </CardContent>
            </Card>
        </section>
    );
}
