import {orpc} from "@/client/rpc/client";
import {History} from "lucide-react";
import {adminSearchSchema} from "@/shared/schemas/admin.schema";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {PageHeader} from "@/client/components/general/PageHeader";
import {UpdateHistoryTable} from "@/client/components/admin/update-history/UpdateHistoryTable";


export const Route = createFileRoute("/_admin/admin/history")({
    validateSearch: adminSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context: { queryClient }, deps: { search } }) => {
        return queryClient.query({ ...orpc.admin.getAllUpdatesHistory.queryOptions({ input: search }), staleTime: "static" });
    },
    component: AdminGlobalHistory,
});


function AdminGlobalHistory() {
    const filters = Route.useSearch();
    const history = useSuspenseQuery(orpc.admin.getAllUpdatesHistory.queryOptions({ input: filters })).data;

    return (
        <>
            <PageHeader
                eyebrowIcon={History}
                title="Update history"
                eyebrow="Administration"
                asideValue={formatNumber(history.total)}
                asideLabel={filters.search ? "Matching updates" : "Recorded updates"}
                description="Review media list changes across all accounts, including status and progress updates."
            />
            <UpdateHistoryTable
                history={history}
                filters={filters}
            />
        </>
    );
}
