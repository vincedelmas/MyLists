import {Fragment, useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import {formatMs} from "@/lib/utils/formatting/number";
import {buttonVariants} from "@/lib/client/components/ui/button";
import {Archive, Clock, ListTodo, Play, Trash} from "lucide-react";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import type {TaskResult, TaskStatus} from "@/lib/types/tasks.types";
import {FilterSelect} from "@/lib/client/components/general/FilterSelect";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {formatTaskLabel} from "@/lib/client/components/admin/tasks/task-form.utils";
import {TaskRunSheet, taskStatusConfig} from "@/lib/client/components/admin/tasks/TaskRunSheet";
import {useAdminDeleteTaskMutation} from "@/lib/client/react-query/query-mutations/admin.mutations";
import {dateFromUTCInput, formatDateTime, formatRelativeTime, toDateTimeAttribute} from "@/lib/utils/formatting/date";


const statusOptions = [
    { value: "all", label: "All statuses" },
    { value: "completed", label: "Completed" },
    { value: "partial", label: "Partial" },
    { value: "failed", label: "Failed" },
] as const;

const localDayFormatter = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric" });
const formatLocalDay = (iso: string) => localDayFormatter.format(dateFromUTCInput(iso));


export function TaskArchive({ tasks }: { tasks: TaskResult[] }) {
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState<TaskStatus | "all">("all");
    const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
    const deleteTaskMutation = useAdminDeleteTaskMutation();

    const query = search.trim().toLowerCase();
    const filteredTasks = tasks.filter(run => {
        if (status !== "all" && run.status !== status) return false;
        return !query || `${run.taskName} ${formatTaskLabel(run.taskName)} ${run.taskId} ${run.errorMessage ?? ""}`
            .toLowerCase().includes(query);
    });

    const selectedRun = selectedTaskId ? tasks.find(r => r.taskId === selectedTaskId) : undefined;
    const isClearingAll = deleteTaskMutation.isPending && !deleteTaskMutation.variables.data.taskId;

    return (
        <section className="my-6 flex min-w-0 flex-col gap-4" aria-label="Archived task runs">
            <SectionHeader
                title="Run history"
                description="Completed, partial, and failed runs, newest first. Select a run to inspect its trace, metrics, and logs."
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
                    <SearchInput
                        value={search}
                        className="w-full sm:w-80"
                        aria-label="Search archived tasks"
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Search by task name, run ID, or error…"
                    />
                    <FilterSelect
                        value={status}
                        className="w-40"
                        onChange={setStatus}
                        options={statusOptions}
                        label="Task run status"
                    />
                </div>
                <div className="flex items-center gap-2">
                    {tasks.length > 0 &&
                        <LoadingButton
                            size="sm"
                            variant="outline"
                            className="text-destructive"
                            isLoading={isClearingAll}
                            disabled={deleteTaskMutation.isPending}
                            icon={<Trash data-icon="inline-start"/>}
                            onClick={() => deleteTaskMutation.mutate({ data: {} })}
                        >
                            Clear all
                        </LoadingButton>
                    }
                    <Link to="/admin/admin-tasks" className={buttonVariants({ variant: "outline", size: "sm" })}>
                        <ListTodo data-icon="inline-start"/>
                        Available tasks
                    </Link>
                </div>
            </div>

            {filteredTasks.length > 0 ?
                <div className="divide-y overflow-hidden rounded-xl border bg-card">
                    {filteredTasks.map((run, idx) => {
                        const day = formatLocalDay(run.startedAt);
                        const showDay = idx === 0 || formatLocalDay(filteredTasks[idx - 1].startedAt) !== day;

                        const config = taskStatusConfig[run.status];
                        const StatusIcon = config.icon;
                        const TriggerIcon = run.triggeredBy === "cron/cli" ? Clock : Play;
                        const isSelected = run.taskId === selectedTaskId;
                        const isDeleting = deleteTaskMutation.isPending && deleteTaskMutation.variables.data.taskId === run.taskId;

                        const completedSteps = run.steps.filter(s => s.status === "completed").length;
                        const errors = run.logs.filter(l => l.level === "error").length;
                        const warns = run.logs.length - errors;
                        const metricEntries = Object.entries(run.metrics);

                        return (
                            <Fragment key={run.taskId}>
                                {showDay &&
                                    <div className="bg-muted/50 px-4 py-2 text-xs font-medium text-muted-foreground">
                                        {day}
                                    </div>
                                }
                                <div className={cn(
                                    "flex items-center transition-colors hover:bg-muted/50",
                                    isSelected && "bg-primary/10 shadow-[inset_2px_0_0_var(--primary)]",
                                )}>
                                    <button
                                        type="button"
                                        aria-current={isSelected ? "true" : undefined}
                                        onClick={() => setSelectedTaskId(run.taskId)}
                                        className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3.5 pr-3 pl-4 text-left text-sm sm:grid-cols-[auto_minmax(0,1.4fr)_minmax(140px,1fr)_68px_96px]"
                                    >
                                        <StatusIcon aria-label={run.status} className={cn("size-4 shrink-0", config.text)}/>

                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="truncate font-medium">{formatTaskLabel(run.taskName)}</span>
                                                <span className="hidden shrink-0 font-mono text-[11px] text-muted-foreground/75 sm:inline">
                                                    #{run.taskId.slice(0, 6)}
                                                </span>
                                            </div>
                                            {run.errorMessage && <p className="truncate text-xs text-destructive">{run.errorMessage}</p>}
                                        </div>

                                        <div className="hidden min-w-0 items-center gap-2 sm:flex">
                                            {run.steps.length > 0 ?
                                                <>
                                                    <div className="flex items-center gap-0.5">
                                                        {run.steps.map((step, i) =>
                                                            <span
                                                                key={`${step.startedAt}-${step.name}-${i}`}
                                                                title={`${step.name} · ${formatMs(step.durationMs)}`}
                                                                className={cn("h-2.5 w-1 rounded-xs", taskStatusConfig[step.status].bar)}
                                                            />
                                                        )}
                                                    </div>
                                                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                                        {completedSteps}/{run.steps.length}
                                                    </span>
                                                </>
                                                : metricEntries.length > 0 &&
                                                <span className="truncate font-mono text-xs text-muted-foreground">
                                                    {metricEntries[0][0]}: <strong className="font-medium text-foreground">{metricEntries[0][1]}</strong>
                                                    {metricEntries.length > 1 && ` +${metricEntries.length - 1}`}
                                                </span>
                                            }
                                            {run.logs.length > 0 &&
                                                <span className={cn("shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]", errors > 0 ? "bg-destructive/15 text-destructive" : "bg-warning/15 text-warning")}>
                                                    {[errors > 0 && `${errors}e`, warns > 0 && `${warns}w`].filter(Boolean).join(" ")}
                                                </span>
                                            }
                                        </div>

                                        <span className="text-right font-mono text-xs tabular-nums">{formatMs(run.durationMs)}</span>

                                        <span
                                            title={`${run.triggeredBy} · ${formatDateTime(run.startedAt, { seconds: true })}`}
                                            className="hidden items-center justify-end gap-1.5 text-xs text-muted-foreground sm:flex"
                                        >
                                            <TriggerIcon className="size-3 shrink-0"/>
                                            <time dateTime={toDateTimeAttribute(run.startedAt)} className="truncate">
                                                {formatRelativeTime(run.startedAt)}
                                            </time>
                                        </span>
                                    </button>
                                    <div className="pr-3">
                                        <LoadingButton
                                            size="icon-sm"
                                            title="Delete run"
                                            icon={<Trash/>}
                                            isLoading={isDeleting}
                                            variant="destructiveGhost"
                                            disabled={deleteTaskMutation.isPending}
                                            aria-label={`Delete ${formatTaskLabel(run.taskName)} run`}
                                            onClick={() => deleteTaskMutation.mutate({ data: { taskId: run.taskId } })}
                                        />
                                    </div>
                                </div>
                            </Fragment>
                        );
                    })}
                </div>
                :
                <EmptyState
                    icon={Archive}
                    className="py-8"
                    message={query || status !== "all" ? "No archived runs match these filters." : "No task runs archived yet."}
                />
            }

            {selectedRun &&
                <TaskRunSheet run={selectedRun} key={selectedRun.taskId} onClose={() => setSelectedTaskId(null)}/>
            }
        </section>
    );
}
