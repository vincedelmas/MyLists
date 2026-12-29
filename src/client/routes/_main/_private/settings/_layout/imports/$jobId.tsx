import {useState} from "react";
import {cn} from "@/client/utils/classnames";
import {Button} from "@/client/components/ui/button";
import {formatDateTime} from "@/shared/utils/formatting/date";
import {formatNumber} from "@/shared/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {createFileRoute, Link} from "@tanstack/react-router";
import {EmptyState} from "@/client/components/general/EmptyState";
import {Pagination} from "@/client/components/general/Pagination";
import {TabItem, TabNav} from "@/client/components/general/TabNav";
import {useQueryClient, useSuspenseQuery} from "@tanstack/react-query";
import {SearchInput} from "@/client/components/general/SearchInput";
import {useSearchNavigate} from "@/client/hooks/use-search-navigate";
import {Alert, AlertDescription} from "@/client/components/ui/alert";
import {Progress, ProgressLabel} from "@/client/components/ui/progress";
import {ArrowLeft, ArrowUpRight, CheckCircle2, Search, Trash2} from "lucide-react";
import {ImportMatchDialog} from "@/client/components/imports/ImportMatchDialog";
import {ImportItemStatus, ImportJobStatus, type MediaType} from "@/shared/utils/enums";
import {useConfirmDeleteImportJob} from "@/client/rpc/mutations/imports.mutations";
import {ImportItemStatusBadge, ImportStatusBadge} from "@/client/components/imports/ImportStatusBadge";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/client/components/ui/table";
import {orpc} from "@/client/rpc/client";
import type {ImportJobItem} from "@/client/rpc/types";
import {parseIntParam} from "@/shared/schemas/common.schema";
import {type ImportItemsFilter, validateImportReportSearch} from "@/shared/schemas/imports.schema";
import {formatImportedPayloadSummary, formatImportMediaType, formatImportSource, isImportJobActive} from "@/shared/utils/imports";


const getImportItemsInput = (jobId: number, params: { page?: number; filter?: ImportItemsFilter; search?: string }) => ({
    jobId,
    perPage: 25,
    page: params.page ?? 1,
    filter: params.filter ?? "issues",
    search: params.search?.trim() || undefined,
});


export const Route = createFileRoute("/_main/_private/settings/_layout/imports/$jobId")({
    params: parseIntParam("jobId"),
    validateSearch: validateImportReportSearch,
    loaderDeps: ({ search: { page, filter, search } }) => ({ page, filter, search }),
    loader: async ({ params: { jobId }, deps, context: { queryClient } }) => {
        const job = await queryClient.query({ ...orpc.imports.getJob.queryOptions({ input: { id: jobId } }), staleTime: "static" });
        const activeFilter: ImportItemsFilter = deps.filter ?? (job.skippedCount + job.failedCount > 0 ? "issues" : "completed");

        await queryClient.query({
            ...orpc.imports.getItems.queryOptions({
                input: getImportItemsInput(jobId, { page: deps.page, filter: activeFilter, search: deps.search }),
            }),
            staleTime: "static",
        });

        return { job, activeFilter };
    },
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${formatImportSource(loaderData.job.source)} Import - MyLists` }] : [],
    }),
    component: ImportReportPage,
});


function ImportReportPage() {
    const filters = Route.useSearch();
    const { jobId } = Route.useParams();
    const navigate = Route.useNavigate();
    const queryClient = useQueryClient();
    const { activeFilter } = Route.useLoaderData();
    const { data: job } = useSuspenseQuery(orpc.imports.getJob.queryOptions({ input: { id: jobId } }));
    const { confirmDelete, isPending: isDeleting } = useConfirmDeleteImportJob();
    const [matchingItem, setMatchingItem] = useState<ImportJobItem | null>(null);
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(filters, { resetScroll: false });

    const isActive = isImportJobActive(job.status);

    const isTerminal = !isActive;
    const issueCount = job.skippedCount + job.failedCount;
    const canDelete = isTerminal || job.status === ImportJobStatus.QUEUED;

    const isPaused = job.status === ImportJobStatus.QUEUED && Boolean(job.nextAttemptAt);
    const progressPct = job.totalCount > 0 ? Math.round((job.processedCount / job.totalCount) * 100) : 0;

    const expectedFilterCount = activeFilter === "issues"
        ? issueCount
        : activeFilter === "completed"
            ? job.completedCount : activeFilter === "existing"
                ? job.existingCount : activeFilter === "skipped"
                    ? job.skippedCount : activeFilter === "failed"
                        ? job.failedCount : job.totalCount;

    const { data: itemsData } = useSuspenseQuery(orpc.imports.getItems.queryOptions({
        input: getImportItemsInput(jobId, { page: filters.page, filter: activeFilter, search: filters.search }),
        refetchInterval: (query) => {
            if (isActive) return 5_000;
            const data = query.state.data;

            if (!data) return false;
            const hasStaleActiveRows = data.items.some(
                (item) => item.status === ImportItemStatus.QUEUED || item.status === ImportItemStatus.PROCESSING,
            );

            const countMismatch = !filters.search && data.total !== expectedFilterCount;
            return hasStaleActiveRows || countMismatch ? 500 : false;
        },
    }));

    const handleDelete = async () => {
        if (!await confirmDelete(job)) return;
        await navigate({ to: "/settings/imports", replace: true });
        queryClient.removeQueries({ queryKey: orpc.imports.getJob.queryKey({ input: { id: job.jobId } }) });
    };

    const statusLine = isPaused
        ? `Paused · Automatic retry after ${formatDateTime(job.nextAttemptAt)}`
        : job.status === ImportJobStatus.PROCESSING
            ? "Processing in the background · Updates automatically"
            : job.status === ImportJobStatus.QUEUED
                ? job.jobsAhead
                    ? `${job.jobsAhead} import${job.jobsAhead > 1 ? "s" : ""} ahead · Runs every 2 min`
                    : "Waiting to start · Runs every 2 min"
                : isTerminal
                    ? `Finished ${formatDateTime(job.finishedAt ?? job.updatedAt)} · ${formatNumber(job.totalCount)} items · Imported silently`
                    : "Validating your file · Updates automatically";

    const filterTabs: TabItem<ImportItemsFilter>[] = [
        { id: "issues", label: <span className="normal-case">To review ({formatNumber(issueCount)})</span> },
        { id: "completed", label: <span className="normal-case">Added ({formatNumber(job.completedCount)})</span> },
        { id: "existing", label: <span className="normal-case">Already in list ({formatNumber(job.existingCount)})</span> },
        { id: "all", label: <span className="normal-case">All ({formatNumber(job.totalCount)})</span> },
    ];

    const statTiles: { filter: ImportItemsFilter; label: string; value: number; colorClass?: string }[] = [
        { filter: "completed", label: "Added to lists", value: job.completedCount, colorClass: "text-success" },
        { filter: "existing", label: "Already in list", value: job.existingCount },
        { filter: "skipped", label: "Unmatched", value: job.skippedCount, colorClass: job.skippedCount > 0 ? "text-warning" : undefined },
        { filter: "failed", label: "Failed", value: job.failedCount, colorClass: job.failedCount > 0 ? "text-destructive" : undefined },
    ];

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5">
                    <Button
                        size="xs"
                        variant="ghost"
                        nativeButton={false}
                        className="-ml-2 text-muted-foreground"
                        render={<Link to="/settings/imports"/>}
                    >
                        <ArrowLeft data-icon="inline-start"/>
                        Back to Imports
                    </Button>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-lg font-bold">
                            {formatImportSource(job.source)} import
                        </h3>
                        <ImportStatusBadge
                            status={job.status}
                            reviewCount={issueCount}
                            nextAttemptAt={job.nextAttemptAt}
                        />
                    </div>

                    <p className="text-xs text-muted-foreground">
                        {statusLine}
                    </p>
                </div>

                {canDelete &&
                    <Button
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => void handleDelete()}
                        variant={isTerminal ? "destructiveGhost" : "destructive"}
                    >
                        <Trash2 data-icon="inline-start"/>
                        {job.status === ImportJobStatus.QUEUED ? "Cancel" : "Delete report"}
                    </Button>
                }
            </div>

            {isActive &&
                <div className="rounded-xl border bg-card p-4">
                    <Progress value={progressPct}>
                        <ProgressLabel>
                            Items processed
                        </ProgressLabel>
                        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                            {formatNumber(job.processedCount)} / {formatNumber(job.totalCount)} ({progressPct}%)
                        </span>
                    </Progress>
                </div>
            }

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {statTiles.map((tile) => {
                    const isSelected = activeFilter === tile.filter;

                    return (
                        <Link
                            key={tile.filter}
                            params={{ jobId }}
                            resetScroll={false}
                            to="/settings/imports/$jobId"
                            search={{ ...filters, filter: tile.filter, page: 1 }}
                            className={cn("rounded-xl border bg-card p-3.5 text-left transition hover:border-brand/60",
                                isSelected && "border-brand bg-brand/5",
                            )}
                        >
                            <div className={cn("text-2xl font-bold tabular-nums", tile.colorClass)}>
                                {formatNumber(tile.value)}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                                {tile.label}
                            </div>
                        </Link>
                    );
                })}
            </div>

            {job.error &&
                <Alert variant={isPaused ? "default" : "destructive"}>
                    <AlertDescription>
                        {job.error}
                    </AlertDescription>
                </Alert>
            }

            <div className="space-y-4">
                <TabNav
                    tabs={filterTabs}
                    value={activeFilter}
                    triggerClassName="px-3.5 py-2.5 text-xs sm:text-sm"
                    renderTrigger={(tab, props) =>
                        <Link
                            {...props}
                            params={{ jobId }}
                            resetScroll={false}
                            to="/settings/imports/$jobId"
                            search={{ ...filters, filter: tab.id, page: 1 }}
                        />
                    }
                />

                <SearchInput
                    value={localSearch}
                    onChange={handleInputChange}
                    className="w-full sm:max-w-xs"
                    placeholder="Filter by title..."
                    aria-label="Filter items by title"
                />

                <div className="overflow-hidden rounded-xl border bg-card">
                    <Table aria-label="Import report items">
                        <TableHeader>
                            <TableRow>
                                <TableHead>Title</TableHead>
                                <TableHead>Date</TableHead>
                                <TableHead>Type</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Details</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {itemsData.items.length === 0 &&
                                <TableRow>
                                    <TableCell colSpan={5} className="h-28 text-center">
                                        <EmptyState
                                            icon={CheckCircle2}
                                            message={filters.search
                                                ? `No items matching "${filters.search}".`
                                                : activeFilter === "issues"
                                                    ? "Nothing to review — all items are resolved."
                                                    : "No items in this view."
                                            }
                                        />
                                    </TableCell>
                                </TableRow>
                            }
                            {itemsData.items.map((item) => {
                                const payloadSummary = formatImportedPayloadSummary(item.payload);
                                const canLink = Boolean(item.matchedMediaId && item.mediaType && item.mediaType !== "tv");
                                const isUnresolved = item.status === ImportItemStatus.SKIPPED || item.status === ImportItemStatus.FAILED;

                                const canFindAndAdd = isTerminal
                                    && isUnresolved
                                    && Boolean(item.mediaType)
                                    && typeof item.payload?.status === "string";

                                return (
                                    <TableRow key={item.id}>
                                        <TableCell className="font-medium">
                                            {canLink ?
                                                <Link
                                                    to="/details/$mediaType/$mediaId"
                                                    params={{ mediaId: item.matchedMediaId!, mediaType: item.mediaType as MediaType }}
                                                    className="inline-flex items-center gap-1 hover:text-brand hover:underline underline-offset-4"
                                                >
                                                    <span>{item.name ?? DEFAULT_DASH_FALLBACK}</span>
                                                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground"/>
                                                </Link>
                                                :
                                                <span>
                                                    {item.name ?? DEFAULT_DASH_FALLBACK}
                                                </span>
                                            }
                                        </TableCell>
                                        <TableCell className="tabular-nums text-muted-foreground">
                                            {item.releaseDate ?? DEFAULT_DASH_FALLBACK}
                                        </TableCell>
                                        <TableCell>
                                            {formatImportMediaType(item.mediaType)}
                                        </TableCell>
                                        <TableCell>
                                            <ImportItemStatusBadge status={item.status}/>
                                        </TableCell>
                                        <TableCell className="max-w-md whitespace-normal">
                                            {isUnresolved ?
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="text-xs text-muted-foreground">
                                                        {item.statusReason ?? DEFAULT_DASH_FALLBACK}
                                                    </span>
                                                    {canFindAndAdd &&
                                                        <Button size="xs" variant="outline" onClick={() => setMatchingItem(item)}>
                                                            <Search data-icon="inline-start"/>
                                                            Find &amp; Add
                                                        </Button>
                                                    }
                                                </div>
                                                : item.status === ImportItemStatus.EXISTING ?
                                                    <span className="text-xs text-muted-foreground">
                                                        Kept existing entry untouched
                                                    </span>
                                                    :
                                                    <span className="text-xs text-muted-foreground">
                                                        {[payloadSummary, item.statusReason]
                                                            .filter(Boolean).join(" · ") || DEFAULT_DASH_FALLBACK
                                                        }
                                                    </span>
                                            }
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>

                <Pagination
                    currentPage={itemsData.page}
                    totalPages={itemsData.pages}
                    onChangePage={(page) => void updateFilters({ page })}
                />
            </div>

            <ImportMatchDialog
                jobId={job.jobId}
                item={matchingItem}
                onClose={() => setMatchingItem(null)}
            />
        </div>
    );
}
