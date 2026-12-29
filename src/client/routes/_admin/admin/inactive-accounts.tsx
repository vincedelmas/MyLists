import {orpc} from "@/client/rpc/client";
import {History} from "lucide-react";
import {adminSearchSchema} from "@/shared/schemas/admin.schema";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {PageHeader} from "@/client/components/general/PageHeader";
import {InactiveAccountStats} from "@/client/components/admin/inactive-accounts/InactiveAccountStats";
import {InactiveAccountsTable} from "@/client/components/admin/inactive-accounts/InactiveAccountsTable";


export const Route = createFileRoute("/_admin/admin/inactive-accounts")({
    validateSearch: adminSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context: { queryClient }, deps: { search } }) => {
        return queryClient.query({ ...orpc.admin.getInactiveAccountDeletions.queryOptions({ input: search }), staleTime: "static" });
    },
    component: InactiveAccountsPage,
});


function InactiveAccountsPage() {
    const filters = Route.useSearch();
    const apiData = useSuspenseQuery(orpc.admin.getInactiveAccountDeletions.queryOptions({ input: filters })).data;

    return (
        <>
            <PageHeader
                eyebrowIcon={History}
                eyebrow="Administration"
                title="Inactive accounts"
                asideValue={formatNumber(apiData.total)}
                asideLabel={filters.search ? "Matching records" : "Lifecycle records"}
                description="Monitor inactivity warnings, returning accounts, and automated account deletions."
            />
            <InactiveAccountStats
                stats={apiData.stats}
            />
            <InactiveAccountsTable
                apiData={apiData}
                filters={filters}
            />
        </>
    );
}
