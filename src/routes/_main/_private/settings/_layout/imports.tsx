import {useQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {Button} from "@/lib/client/components/ui/button";
import {ArrowRightLeft, ExternalLink} from "lucide-react";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {IMPORT_CONVERTER_URL, IMPORT_RETENTION_DAYS} from "@/lib/utils/constants";
import {ImportUploadForm} from "@/lib/client/components/imports/ImportUploadForm";
import {LatestImportCard} from "@/lib/client/components/imports/LatestImportCard";
import {isImportJobActive} from "@/lib/client/components/imports/import-formatting";
import {latestImportJobOptions} from "@/lib/client/react-query/query-options/imports.options";


export const Route = createFileRoute("/_main/_private/settings/_layout/imports")({
    component: SettingsImportsPage,
});


function SettingsImportsPage() {
    const { data: latestJob, isLoading, isError } = useQuery(latestImportJobOptions());
    const hasActiveJob = Boolean(latestJob && isImportJobActive(latestJob.status));

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/25 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm">
                    <ArrowRightLeft className="size-4 shrink-0 text-brand"/>
                    <span className="text-muted-foreground">
                        Exporting from Letterboxd, IMDb, Goodreads, MyAnimeList, Steam, or others?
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

            {isLoading ?
                <div className="flex justify-center rounded-xl border bg-muted/20 p-8">
                    <Spinner/>
                </div>
                : isError ?
                    <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
                        Could not load your import status.
                    </div>
                    :
                    <>
                        {!hasActiveJob &&
                            <section className="flex flex-col gap-3">
                                <ImportUploadForm/>
                                <p className="text-xs text-muted-foreground">
                                    Existing list entries stay untouched · Processing runs in the background every 2 min · Finished import reports are cleared
                                    after {IMPORT_RETENTION_DAYS} days.
                                </p>
                            </section>
                        }

                        {latestJob &&
                            <LatestImportCard
                                job={latestJob}
                                key={latestJob.jobId}
                            />
                        }
                    </>
            }
        </div>
    );
}
