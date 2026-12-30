import {formatNumber} from "@/shared/utils/formatting/number";
import type {RouterOutputs} from "@/client/rpc/types";
import {Progress, ProgressLabel} from "@/client/components/ui/progress";
import {CompactStatsGrid} from "@/client/components/media-stats/CompactStatsGrid";
import {AlertTriangle, CheckCircle2, CopyCheck, SearchX} from "lucide-react";


interface ImportJobProgressProps {
    jobId: number;
    job: Pick<
        RouterOutputs["imports"]["getJob"],
        "totalCount" | "processedCount" | "completedCount" | "existingCount" | "skippedCount" | "failedCount"
    >;
}


export function ImportJobProgress({ jobId, job }: ImportJobProgressProps) {
    const progress = job.totalCount ? Math.round(job.processedCount / job.totalCount * 100) : 0;

    return (
        <div role="group" className="flex flex-col gap-5" aria-label={`Import ${jobId} progress summary`}>
            <Progress value={progress}>
                <ProgressLabel>
                    Items processed
                </ProgressLabel>
                <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                    {formatNumber(job.processedCount)} / {formatNumber(job.totalCount)}
                </span>
            </Progress>
            <CompactStatsGrid
                columns={4}
                items={[
                    {
                        label: "Added",
                        value: formatNumber(job.completedCount),
                        icon: <CheckCircle2 className="size-4"/>,
                    },
                    {
                        label: "Already in list",
                        value: formatNumber(job.existingCount),
                        icon: <CopyCheck className="size-4"/>,
                    },
                    {
                        label: "Unmatched",
                        value: formatNumber(job.skippedCount),
                        icon: <SearchX className="size-4"/>,
                    },
                    {
                        label: "Failed",
                        value: formatNumber(job.failedCount),
                        icon: <AlertTriangle className="size-4"/>,
                    },
                ]}
            />
        </div>
    );
}
