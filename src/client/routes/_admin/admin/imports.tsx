import {orpc} from "@/client/rpc/client";
import {Upload} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {adminSearchSchema} from "@/shared/schemas/admin.schema";
import {PageHeader} from "@/client/components/general/PageHeader";
import {ImportDirectory} from "@/client/components/admin/imports/ImportDirectory";


export const Route = createFileRoute("/_admin/admin/imports")({
    validateSearch: adminSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context: { queryClient }, deps: { search } }) => {
        return queryClient.query({ ...orpc.admin.getImports.queryOptions({ input: search }), staleTime: "static" });
    },
    component: AdminImportsPage,
});


function AdminImportsPage() {
    const filters = Route.useSearch();
    const history = useSuspenseQuery(orpc.admin.getImports.queryOptions({ input: filters }));

    return (
        <>
            <PageHeader
                title="Imports"
                eyebrowIcon={Upload}
                eyebrow="Administration"
                asideValue={formatNumber(history.data.total)}
                asideLabel={filters.search || filters.status ? "Matching imports" : "Import jobs"}
                description="Monitor imports across all accounts, processing times, and rows that need attention."
            />
            <ImportDirectory
                filters={filters}
                history={history.data}
                onRefresh={history.refetch}
                isRefreshError={history.isError}
                isRefreshing={history.isFetching}
            />
        </>
    );
}
