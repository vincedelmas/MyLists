import {useState} from "react";
import {simpleSearchSchema} from "@/lib/schemas/common.schema";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {useSuspenseQuery} from "@tanstack/react-query";
import {Checkbox} from "@/lib/client/components/ui/checkbox";
import {createFileRoute, Link} from "@tanstack/react-router";
import {Payload} from "@/lib/client/components/general/Payload";
import {DataTable} from "@/lib/client/components/general/DataTable";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {allUpdatesOptions} from "@/lib/client/react-query/query-options";
import {RelativeTime} from "@/lib/client/components/general/RelativeTime";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {TablePagination} from "@/lib/client/components/general/TablePagination";
import {useDeleteAllUpdatesMutation} from "@/lib/client/react-query/query-mutations/user-media.mutations";
import {ColumnDef, rowSelectionFeature, RowSelectionState, tableFeatures, useTable} from "@tanstack/react-table";


export const Route = createFileRoute("/_main/_viewer/profile/$username/_header/history")({
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    context: ({ params: { username }, deps: { search } }) => ({
        allUpdatesQueryOptions: allUpdatesOptions(username, search),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.allUpdatesQueryOptions, staleTime: "static" });
    },
    component: AllUpdates,
    head: () => ({ meta: [{ title: "History - MyLists" }] }),
});


const features = tableFeatures({ rowSelectionFeature });


function AllUpdates() {
    const { currentUser } = useAuth();
    const filters = Route.useSearch();
    const { username } = Route.useParams();
    const deleteUpdateMutation = useDeleteAllUpdatesMutation();
    const { allUpdatesQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(allUpdatesQueryOptions).data;
    const [rowSelected, setRowSelected] = useState<RowSelectionState>({});
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(filters, { resetScroll: false });

    const isCurrent = (currentUser?.name === username);

    const deleteSelectedRows = async () => {
        const selectedIds = Object.keys(rowSelected).map((key) => table.getRow(key).original.id);
        await deleteUpdateMutation.mutateAsync({ data: { updateIds: selectedIds } });
        setRowSelected({});
    };

    const columns: ColumnDef<typeof features, typeof apiData.items[number]>[] = [
        {
            id: "select",
            header: ({ table }) => (
                <>
                    {isCurrent &&
                        <Checkbox
                            aria-label="Select all"
                            checked={table.getIsAllRowsSelected()}
                            onCheckedChange={(value) => table.toggleAllRowsSelected(value)}
                            indeterminate={table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()}
                        />
                    }
                </>
            ),
            cell: ({ row }) => (
                <>
                    {isCurrent &&
                        <Checkbox
                            aria-label="Select row"
                            checked={row.getIsSelected()}
                            onCheckedChange={(value) => row.toggleSelected(value)}
                        />
                    }
                </>
            ),
        },
        {
            accessorKey: "mediaName",
            header: "Name",
            cell: ({ row: { original } }) => {
                return (
                    <div className="flex items-center gap-3">
                        <MainThemeIcon
                            size={15}
                            type={original.mediaType}
                        />
                        <Link
                            to="/details/$mediaType/$mediaId"
                            params={{ mediaType: original.mediaType, mediaId: original.mediaId }}
                        >
                            {original.mediaName}
                        </Link>
                    </div>
                );
            },
        },
        {
            accessorKey: "update",
            header: "Update",
            cell: ({ row }) => <Payload update={row.original}/>,
        },
        {
            accessorKey: "timestamp",
            header: "Date",
            cell: ({ row }) => <RelativeTime date={row.original.timestamp}/>,
        },
    ];

    const table = useTable({
        columns,
        features,
        data: apiData?.items ?? [],
        onRowSelectionChange: setRowSelected,
        state: { rowSelection: rowSelected },
    });

    return (
        <div className="flex flex-col mx-auto mb-8 pt-6">
            <header>
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                    History
                </h2>
                <p className="text-sm text-muted-foreground">
                    {isCurrent ? "All of your media feeds." : `All the feeds of ${username}.`}
                </p>
            </header>
            <div className="mt-6">
                <div className="w-full max-w-5xl mx-auto mt-4">
                    <div className="flex justify-between items-center pb-3">
                        <div className="flex items-center gap-2">
                            <SearchInput
                                className="w-55"
                                value={localSearch}
                                onChange={handleInputChange}
                                placeholder="Search by name..."
                            />
                        </div>
                        {(isCurrent && Object.keys(rowSelected).length !== 0) &&
                            <LoadingButton
                                onClick={deleteSelectedRows}
                                isLoading={deleteUpdateMutation.isPending}
                                disabled={Object.keys(rowSelected).length === 0}
                            >
                                Delete Selected
                            </LoadingButton>
                        }
                    </div>
                    <DataTable
                        table={table}
                        getIsRowSelected={(row) => row.getIsSelected()}
                        getRowClassName={(row) => deleteUpdateMutation.isPending && row.getIsSelected() ? "opacity-50" : undefined}
                    />
                    <div className="mt-3">
                        <TablePagination
                            pageSize={25}
                            page={filters.page}
                            total={apiData?.total ?? 0}
                            visibleRowCount={apiData?.items.length ?? 0}
                            onPageChange={(page) => updateFilters({ page })}
                            selectedRowCount={table.getSelectedRowModel().rows.length}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
