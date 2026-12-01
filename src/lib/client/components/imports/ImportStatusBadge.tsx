import {ImportJobStatus} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {AlertTriangle, CheckCircle2, Clock3, ListRestart, Loader2} from "lucide-react";


export const ImportStatusBadge = ({ status, nextAttemptAt }: { status: string; nextAttemptAt?: string | null }) => {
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
        return <Badge variant="warning"><ListRestart data-icon="inline-start"/>Completed with errors</Badge>;
    }

    if (status === ImportJobStatus.FAILED || status === ImportJobStatus.CANCELLED) {
        const label = status === ImportJobStatus.FAILED ? "Failed" : "Cancelled";
        return <Badge variant="destructive"><AlertTriangle data-icon="inline-start"/>{label}</Badge>;
    }

    return <Badge variant="outline"><Clock3 data-icon="inline-start"/>Queued</Badge>;
};
