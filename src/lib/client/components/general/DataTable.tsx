import {cn} from "@/lib/utils/classnames";
import {CSSProperties, ReactNode} from "react";
import {Button} from "@/lib/client/components/ui/button";
import {ArrowDown, ArrowUp, ChevronsUpDown} from "lucide-react";
import {Cell, flexRender, Header, ReactTable, Row, RowData, TableFeatures} from "@tanstack/react-table";
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/lib/client/components/ui/table";


type SortableColumn = {
    getCanSort?: () => boolean;
    toggleSorting?: () => void;
    getIsSorted?: () => false | "asc" | "desc";
};


interface DataTableProps<TFeatures extends TableFeatures, TData extends RowData> {
    className?: string;
    ariaLabel?: string;
    emptyMessage?: ReactNode;
    table: ReactTable<TFeatures, TData>;
    getIsRowSelected?: (row: Row<TFeatures, TData>) => boolean;
    getRowClassName?: (row: Row<TFeatures, TData>) => string | undefined;
    getCellStyle?: (cell: Cell<TFeatures, TData, unknown>) => CSSProperties | undefined;
}


function renderHeader<TFeatures extends TableFeatures, TData extends RowData>(header: Header<TFeatures, TData, unknown>) {
    if (header.isPlaceholder) return null;

    const content = flexRender(header.column.columnDef.header, header.getContext());
    const column = header.column as SortableColumn;

    if (!column.getCanSort?.() || !column.toggleSorting || !column.getIsSorted) {
        return content;
    }

    const direction = column.getIsSorted();
    const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ChevronsUpDown;

    return (
        <Button
            size="xs"
            variant="ghost"
            onClick={() => column.toggleSorting!()}
            title={direction ? `Sorted ${direction === "asc" ? "ascending" : "descending"}` : "Sort column"}
        >
            {content}
            <Icon data-icon="inline-end" aria-hidden="true"/>
        </Button>
    );
}


export function DataTable<TFeatures extends TableFeatures, TData extends RowData>(props: DataTableProps<TFeatures, TData>) {
    const { table, emptyMessage = "No results.", className, ariaLabel, getIsRowSelected, getRowClassName, getCellStyle } = props;
    const rows = table.getRowModel().rows;

    return (
        <div className={cn("overflow-hidden rounded-xl border p-3 pt-0 shadow-xs", className)}>
            <Table aria-label={ariaLabel}>
                <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) =>
                        <TableRow key={headerGroup.id}>
                            {headerGroup.headers.map((header) =>
                                <TableHead key={header.id}>
                                    {renderHeader(header)}
                                </TableHead>
                            )}
                        </TableRow>
                    )}
                </TableHeader>
                <TableBody>
                    {rows.length ?
                        rows.map((row) =>
                            <TableRow key={row.id} data-state={getIsRowSelected?.(row) ? "selected" : undefined} className={getRowClassName?.(row)}>
                                {row.getAllCells().map((cell) =>
                                    <TableCell key={cell.id} style={getCellStyle?.(cell)}>
                                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                    </TableCell>
                                )}
                            </TableRow>
                        )
                        :
                        <TableRow>
                            <TableCell colSpan={table.getAllLeafColumns().length} className="h-24 text-center">
                                {emptyMessage}
                            </TableCell>
                        </TableRow>
                    }
                </TableBody>
            </Table>
        </div>
    );
}
