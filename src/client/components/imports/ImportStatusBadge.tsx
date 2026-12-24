import {Badge} from "@/client/components/ui/badge";
import {formatNumber} from "@/shared/utils/formatting/number";
import {ImportItemStatus, ImportJobStatus} from "@/shared/utils/enums";
import {AlertTriangle, CheckCircle2, Clock3, ListRestart, Loader2} from "lucide-react";


interface ImportStatusBadgeProps {
    status: string;
    reviewCount?: number;
    nextAttemptAt?: string | null;
}


export const ImportStatusBadge = ({ status, nextAttemptAt, reviewCount }: ImportStatusBadgeProps) => {
    if (status === ImportJobStatus.QUEUED && nextAttemptAt) {
        return <Badge variant="warning"><Clock3 data-icon="inline-start"/>Paused</Badge>;
    }

    if (status === ImportJobStatus.PROCESSING) {
        return <Badge variant="info"><Loader2 data-icon="inline-start" className="animate-spin"/>Processing</Badge>;
    }

    if (status === ImportJobStatus.PARSING) {
        return <Badge variant="info"><Loader2 data-icon="inline-start" className="animate-spin"/>Validating</Badge>;
    }

    if (status === ImportJobStatus.COMPLETED) {
        return <Badge variant="success"><CheckCircle2 data-icon="inline-start"/>Completed</Badge>;
    }

    if (status === ImportJobStatus.COMPLETED_WITH_ERRORS) {
        const label = reviewCount && reviewCount > 0
            ? `${formatNumber(reviewCount)} to review`
            : "Completed with errors";
        return <Badge variant="warning"><ListRestart data-icon="inline-start"/>{label}</Badge>;
    }

    if (status === ImportJobStatus.FAILED || status === ImportJobStatus.CANCELLED) {
        const label = status === ImportJobStatus.FAILED ? "Failed" : "Cancelled";
        return <Badge variant="destructive"><AlertTriangle data-icon="inline-start"/>{label}</Badge>;
    }

    return <Badge variant="outline"><Clock3 data-icon="inline-start"/>Queued</Badge>;
};


export const ImportItemStatusBadge = ({ status }: { status: string }) => {
    if (status === ImportItemStatus.COMPLETED) {
        return <Badge variant="success">Added</Badge>;
    }
    if (status === ImportItemStatus.EXISTING) {
        return <Badge variant="secondary">Already in list</Badge>;
    }
    if (status === ImportItemStatus.SKIPPED) {
        return <Badge variant="warning">Unmatched</Badge>;
    }
    if (status === ImportItemStatus.FAILED) {
        return <Badge variant="destructive">Failed</Badge>;
    }
    return <Badge variant="outline">Pending</Badge>;
};
