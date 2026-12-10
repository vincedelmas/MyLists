import {useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatMs} from "@/lib/utils/formatting/number";
import {capitalize} from "@/lib/utils/formatting/text";
import {formatDateTime} from "@/lib/utils/formatting/date";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {AlertTriangle, CheckCircle, ChevronDown, Trash, XCircle} from "lucide-react";
import type {TaskLog, TaskResult, TaskStatus, TaskStep} from "@/lib/types/tasks.types";
import {formatTaskLabel} from "@/lib/client/components/admin/tasks/task-form.utils";
import {useAdminDeleteTaskMutation} from "@/lib/client/react-query/query-mutations/admin.mutations";
import {Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle} from "@/lib/client/components/ui/sheet";


export const taskStatusConfig: Record<TaskStatus, {
    bar: string;
    text: string;
    icon: typeof CheckCircle;
    badge: "success" | "warning" | "destructive";
}> = {
    completed: { icon: CheckCircle, badge: "success", text: "text-success", bar: "bg-success" },
    partial: { icon: AlertTriangle, badge: "warning", text: "text-warning", bar: "bg-warning" },
    failed: { icon: XCircle, badge: "destructive", text: "text-destructive", bar: "bg-destructive" },
};


type TraceSpan = {
    id: string;
    name: string;
    depth: number;
    offsetMs: number;
    durationMs: number;
    status: TaskStatus;
    events: TaskLog[];
    hasChildren: boolean;
    error: string | null;
    parentId: string | null;
    metrics: Record<string, number | string>;
};


function buildSpans(run: TaskResult): TraceSpan[] {
    const runStartMs = Date.parse(run.startedAt);
    const stepNames = new Set<string>();
    const childSpans: TraceSpan[] = [];

    const walk = (steps: TaskStep[], depth: number, parentId: string) => {
        steps.forEach((step, idx) => {
            const id = `${parentId}/${idx}:${step.name}`;
            const startMs = Date.parse(step.startedAt);
            const hasChildren = Boolean(step.children?.length);
            stepNames.add(step.name);
            childSpans.push({
                id,
                depth,
                parentId,
                hasChildren,
                name: step.name,
                status: step.status,
                metrics: step.metrics,
                durationMs: step.durationMs,
                error: step.error ?? null,
                events: run.logs.filter(l => l.step === step.name),
                offsetMs: Number.isFinite(startMs) && Number.isFinite(runStartMs) ? Math.max(0, startMs - runStartMs) : 0,
            });
            if (hasChildren) walk(step.children!, depth + 1, id);
        });
    };

    walk(run.steps, 1, "__root__");

    return [{
        depth: 0,
        offsetMs: 0,
        parentId: null,
        id: "__root__",
        status: run.status,
        metrics: run.metrics,
        durationMs: run.durationMs,
        hasChildren: run.steps.length > 0,
        name: formatTaskLabel(run.taskName),
        error: run.steps.length === 0 ? run.errorMessage : null,
        events: run.logs.filter(l => !l.step || !stepNames.has(l.step)),
    }, ...childSpans];
}


export function TaskRunSheet({ run, onClose }: { run: TaskResult; onClose: () => void }) {
    const spans = buildSpans(run);
    const hasSteps = spans.length > 1;
    const deleteTaskMutation = useAdminDeleteTaskMutation();
    const [errorsOnly, setErrorsOnly] = useState(false);
    const [expandedIds, setExpandedIds] = useState(
        () => new Set(spans.filter(s => s.depth > 0 && s.hasChildren && s.status !== "completed").map(s => s.id)),
    );
    const [selectedSpanId, setSelectedSpanId] = useState(
        () => [...spans].reverse().find(s => s.depth > 0 && s.status !== "completed")?.id ?? "__root__",
    );

    const byId = new Map(spans.map(s => [s.id, s]));
    const visibleSpans = spans.filter(span => {
        if (errorsOnly) return span.depth === 0 || span.status !== "completed" || span.events.length > 0;
        let pid = span.parentId;
        while (pid && pid !== "__root__") {
            if (!expandedIds.has(pid)) return false;
            pid = byId.get(pid)?.parentId ?? null;
        }
        return true;
    });

    const activeSpan = visibleSpans.find(s => s.id === selectedSpanId) ?? visibleSpans[0];
    const spanStatus = taskStatusConfig[activeSpan.status];
    const SpanIcon = spanStatus.icon;

    const totalMs = Math.max(run.durationMs, 1);
    const spanShare = activeSpan.depth === 0 ? 100 : Math.max(1, Math.round((activeSpan.durationMs / totalMs) * 100));
    const metricEntries = Object.entries(activeSpan.metrics);
    const showFallbackError = Boolean(activeSpan.error && activeSpan.events.length === 0);

    const handleSpanClick = (span: TraceSpan) => {
        setSelectedSpanId(span.id);
        if (span.depth > 0 && span.hasChildren && !errorsOnly) {
            setExpandedIds(prev => {
                const next = new Set(prev);
                if (next.has(span.id)) next.delete(span.id);
                else next.add(span.id);
                return next;
            });
        }
    };

    return (
        <Sheet open onOpenChange={open => { if (!open) onClose(); }}>
            <SheetContent className={cn("gap-0 overflow-hidden p-0 data-[side=right]:w-full", hasSteps ? "data-[side=right]:sm:max-w-4xl" : "data-[side=right]:sm:max-w-xl")}>
                <SheetHeader className="border-b px-5 py-4 pr-12">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                <span title={run.taskId} className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                                    {run.taskId.slice(0, 8)}
                                </span>
                                <span>· {capitalize(run.triggeredBy)} ·</span>
                                <span className="font-mono">{formatDateTime(run.startedAt, { seconds: true })}</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                <SheetTitle className="wrap-break-word">{formatTaskLabel(run.taskName)}</SheetTitle>
                                <Badge variant={taskStatusConfig[run.status].badge}>{capitalize(run.status)}</Badge>
                                <span className="font-mono text-xs text-muted-foreground tabular-nums">{formatMs(run.durationMs)}</span>
                            </div>
                        </div>
                        <LoadingButton
                            size="xs"
                            variant="outline"
                            className="text-destructive"
                            isLoading={deleteTaskMutation.isPending}
                            icon={<Trash data-icon="inline-start"/>}
                            onClick={() => deleteTaskMutation.mutate({ data: { taskId: run.taskId } }, { onSuccess: onClose })}
                        >
                            Delete run
                        </LoadingButton>
                    </div>
                    <SheetDescription className="sr-only">
                        Execution trace, metrics, and logs for {formatTaskLabel(run.taskName)}.
                    </SheetDescription>
                </SheetHeader>

                <div className={cn("grid min-h-0 flex-1 overflow-y-auto md:overflow-hidden", hasSteps && "md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]")}>
                    {hasSteps &&
                        <div className="flex min-h-0 flex-col border-b md:border-r md:border-b-0">
                            <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
                                <span className="text-[11px] font-semibold uppercase tracking-wider">Trace ({visibleSpans.length})</span>
                                {(run.status !== "completed" || run.logs.length > 0) ?
                                    <button
                                        type="button"
                                        aria-pressed={errorsOnly}
                                        onClick={() => setErrorsOnly(v => !v)}
                                        className={cn(
                                            "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition-colors",
                                            errorsOnly ? "border-destructive/40 bg-destructive/10 text-destructive" : "bg-card hover:text-foreground",
                                        )}
                                    >
                                        <span className="size-1.5 rounded-full bg-destructive"/>
                                        Errors only
                                    </button>
                                    :
                                    <span className="font-mono text-[11px]">0 → {formatMs(run.durationMs)}</span>
                                }
                            </div>
                            <div className="flex-1 overflow-y-auto py-1 scrollbar-thin">
                                {visibleSpans.map(span => {
                                    const leftPct = Math.min((span.offsetMs / totalMs) * 100, 96);
                                    const widthPct = Math.min(Math.max((span.durationMs / totalMs) * 100, 2), 100 - leftPct);
                                    const barColor = taskStatusConfig[span.status].bar;
                                    const isExpanded = errorsOnly || expandedIds.has(span.id);

                                    return (
                                        <button
                                            key={span.id}
                                            type="button"
                                            onClick={() => handleSpanClick(span)}
                                            aria-expanded={span.depth > 0 && span.hasChildren ? isExpanded : undefined}
                                            className={cn(
                                                "grid w-full grid-cols-[minmax(120px,1.25fr)_minmax(72px,0.85fr)_52px] items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-muted/50",
                                                span.id === activeSpan.id && "bg-muted/75 shadow-[inset_2px_0_0_var(--primary)]",
                                            )}
                                        >
                                            <span className="flex min-w-0 items-center gap-1.5" style={span.depth > 1 ? { paddingLeft: `${(span.depth - 1) * 14}px` } : undefined}>
                                                {span.depth > 0 && (span.hasChildren ?
                                                    <ChevronDown className={cn("size-3 shrink-0 text-muted-foreground transition-transform", !isExpanded && "-rotate-90")}/>
                                                    : span.depth > 1 ?
                                                        <span className="mb-1 h-3 w-2.5 shrink-0 rounded-bl border-b border-l border-border"/>
                                                        :
                                                        <span className="w-3 shrink-0"/>
                                                )}
                                                <span className={cn("size-1.5 shrink-0 rounded-full", barColor)}/>
                                                <span title={span.name} className={cn("truncate", span.depth === 0 ? "font-semibold" : "font-medium")}>{span.name}</span>
                                            </span>
                                            <span className="relative h-3 rounded-xs bg-muted/70">
                                                <span className={cn("absolute top-0.75 h-1.5 min-w-1 rounded-xs", barColor)} style={{ left: `${leftPct}%`, width: `${widthPct}%` }}/>
                                            </span>
                                            <span className="text-right font-mono text-[11px] text-muted-foreground tabular-nums">{formatMs(span.durationMs)}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    }

                    <div className="flex min-h-0 flex-col bg-muted/20">
                        {hasSteps &&
                            <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
                                <span className="text-[11px] font-semibold uppercase tracking-wider">Span inspector</span>
                                <span className="font-mono text-[11px] tabular-nums">{spanShare}% of run</span>
                            </div>
                        }
                        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 scrollbar-thin">
                            {hasSteps &&
                                <div>
                                    <div className="flex items-center gap-2 text-sm font-semibold wrap-break-word">
                                        <SpanIcon className={cn("size-4 shrink-0", spanStatus.text)}/>
                                        <span>{activeSpan.name}</span>
                                    </div>
                                    <p className="mt-0.5 font-mono text-xs text-muted-foreground tabular-nums">
                                        {formatMs(activeSpan.durationMs)} · {activeSpan.depth === 0 ? "Root execution" : `+${formatMs(activeSpan.offsetMs)} offset`}
                                    </p>
                                </div>
                            }

                            {(showFallbackError || activeSpan.events.length > 0) &&
                                <div className="flex flex-col gap-2">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                        Events ({activeSpan.events.length || 1})
                                    </div>
                                    {showFallbackError &&
                                        <p className="rounded-lg border border-destructive/25 bg-destructive/10 p-2.5 font-mono text-xs wrap-break-word whitespace-pre-wrap text-destructive">
                                            {activeSpan.error}
                                        </p>
                                    }
                                    {activeSpan.events.map((log, idx) =>
                                        <div
                                            key={idx}
                                            className={cn(
                                                "rounded-lg border p-2.5 text-xs",
                                                log.level === "error" ? "border-destructive/25 bg-destructive/10 text-destructive" : "border-warning/25 bg-warning/10 text-warning",
                                            )}
                                        >
                                            <div className="flex items-baseline justify-between gap-2">
                                                <p className="font-medium wrap-break-word whitespace-pre-wrap">{log.message}</p>
                                                <span className="shrink-0 font-mono text-[10px] opacity-80">{formatDateTime(log.time, { seconds: true })}</span>
                                            </div>
                                            {log.data &&
                                                <pre className="mt-2 overflow-auto rounded border bg-card p-2 font-mono text-[11px] text-foreground">
                                                    {JSON.stringify(log.data, null, 2)}
                                                </pre>
                                            }
                                        </div>
                                    )}
                                </div>
                            }

                            <div className="flex flex-col gap-1.5">
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                    {activeSpan.depth === 0 ? "Run metrics" : "Step metrics"} ({metricEntries.length})
                                </div>
                                {metricEntries.length > 0 ?
                                    <div className="divide-y rounded-lg border bg-card">
                                        {metricEntries.map(([key, value]) =>
                                            <div key={key} className="flex items-baseline justify-between gap-3 px-3 py-1.5 font-mono text-xs">
                                                <span className="truncate text-muted-foreground" title={key}>{key}</span>
                                                <span className="shrink-0 font-medium text-foreground">{value}</span>
                                            </div>
                                        )}
                                    </div>
                                    :
                                    <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">
                                        No metrics recorded.
                                    </p>
                                }
                            </div>
                        </div>
                    </div>
                </div>
            </SheetContent>
        </Sheet>
    );
}
