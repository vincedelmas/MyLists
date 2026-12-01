import {AlertTriangle, CheckCircle2} from "lucide-react";
import type {UseQueryResult} from "@tanstack/react-query";
import {formatImportMediaType} from "@/lib/utils/imports";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import type {getImportJobItems} from "@/lib/server/functions/imports";
import {ImportItemStatusBadge} from "@/lib/client/components/imports/ImportStatusBadge";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/lib/client/components/ui/table";


interface ImportJobIssuesTableProps {
    onPageChange: (page: number) => void;
    issueQuery: Pick<UseQueryResult<Awaited<ReturnType<typeof getImportJobItems>>>, "data" | "isLoading" | "isError">;
}


export function ImportJobIssuesTable({ issueQuery, onPageChange }: ImportJobIssuesTableProps) {
    return (
        <div className="flex flex-col gap-3">
            <div>
                <h3 className="flex items-center gap-2 text-base font-bold">
                    <AlertTriangle className="size-4 text-warning"/>
                    Items needing attention
                </h3>
                <p className="text-sm text-muted-foreground">
                    Review the reason for each item. Correct invalid data, retry temporary errors, or add unmatched media manually.
                </p>
            </div>

            {issueQuery.isLoading ?
                <div className="rounded-xl border bg-muted/20 p-5 text-sm text-muted-foreground">
                    <Spinner/>
                </div>
                :
                issueQuery.isError || !issueQuery.data ?
                    <InlineErrorContainer>
                        Import issues could not be loaded.
                    </InlineErrorContainer>
                    :
                    <>
                        <div className="overflow-hidden rounded-xl border">
                            <Table aria-label="Import item issues">
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>#</TableHead>
                                        <TableHead>Name</TableHead>
                                        <TableHead>Date</TableHead>
                                        <TableHead>Type</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Reason</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {issueQuery.data.items.length === 0 &&
                                        <TableRow>
                                            <TableCell colSpan={6} className="h-24 text-center">
                                                <EmptyState
                                                    icon={CheckCircle2}
                                                    message="No item issues to display."
                                                />
                                            </TableCell>
                                        </TableRow>
                                    }
                                    {issueQuery.data.items.map((item) =>
                                        <TableRow key={item.id}>
                                            <TableCell className="tabular-nums text-muted-foreground">
                                                {item.rowNumber}
                                            </TableCell>
                                            <TableCell className="font-medium">
                                                {item.name ?? DEFAULT_DASH_FALLBACK}
                                            </TableCell>
                                            <TableCell className="tabular-nums">
                                                {item.releaseDate ?? DEFAULT_DASH_FALLBACK}
                                            </TableCell>
                                            <TableCell>
                                                {formatImportMediaType(item.mediaType)}
                                            </TableCell>
                                            <TableCell>
                                                <ImportItemStatusBadge status={item.status}/>
                                            </TableCell>
                                            <TableCell className="max-w-xl whitespace-normal text-muted-foreground">
                                                {item.statusReason}
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>

                        <Pagination
                            onChangePage={onPageChange}
                            currentPage={issueQuery.data.page}
                            totalPages={issueQuery.data.pages}
                        />
                    </>
            }
        </div>
    );
}
