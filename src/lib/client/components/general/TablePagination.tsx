import {cn} from "@/lib/utils/classnames";
import {Button} from "@/lib/client/components/ui/button";
import {ArrowLeftToLine, ArrowRightToLine, ChevronLeft, ChevronRight} from "lucide-react";


interface TablePaginationProps {
    page?: number;
    total: number;
    pageSize: number;
    visibleRowCount?: number;
    selectedRowCount?: number;
    onPageChange: (page: number) => void;
}


export function TablePagination({ page = 1, total, pageSize, visibleRowCount, selectedRowCount, onPageChange }: TablePaginationProps) {
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.max(1, page);
    const canPrevious = currentPage > 1;
    const canNext = currentPage < pageCount;

    return (
        <div className={cn("flex items-center justify-between", selectedRowCount === undefined && "justify-end")}>
            {selectedRowCount !== undefined &&
                <div className="flex-1 text-sm text-muted-foreground">
                    {selectedRowCount} of {visibleRowCount ?? 0} row(s) selected.
                </div>
            }
            <div className="flex items-center space-x-6 lg:space-x-8">
                <div className="flex w-25 items-center justify-center text-sm font-medium">
                    Page {currentPage} of {pageCount}
                </div>
                <div className="flex items-center space-x-2">
                    <Button variant="outline" className="hidden size-8 p-0 lg:flex"
                            onClick={() => onPageChange(1)} disabled={!canPrevious}>
                        <span className="sr-only">Go to first page</span>
                        <ArrowLeftToLine className="size-4"/>
                    </Button>
                    <Button variant="outline" className="size-8 p-0" onClick={() => onPageChange(currentPage - 1)}
                            disabled={!canPrevious}>
                        <span className="sr-only">Go to previous page</span>
                        <ChevronLeft className="size-4"/>
                    </Button>
                    <Button variant="outline" className="size-8 p-0" onClick={() => onPageChange(currentPage + 1)}
                            disabled={!canNext}>
                        <span className="sr-only">Go to next page</span>
                        <ChevronRight className="size-4"/>
                    </Button>
                    <Button variant="outline" className="hidden size-8 p-0 lg:flex" disabled={!canNext}
                            onClick={() => onPageChange(pageCount)}>
                        <span className="sr-only">Go to last page</span>
                        <ArrowRightToLine className="size-4"/>
                    </Button>
                </div>
            </div>
        </div>
    );
}
