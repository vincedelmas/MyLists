import {orpc} from "@/client/rpc/client";
import {ImageOff} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {simpleSearchSchema} from "@/shared/schemas/common.schema";
import {PageHeader} from "@/client/components/general/PageHeader";
import {MissingCoverDirectory} from "@/client/components/admin/missing-covers/MissingCoverDirectory";


export const Route = createFileRoute("/_admin/admin/missing-covers")({
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context: { queryClient }, deps: { search } }) => {
        return queryClient.query({ ...orpc.admin.getMissingCovers.queryOptions({ input: search }), staleTime: "static" });
    },
    component: MissingCoversPage,
});


function MissingCoversPage() {
    const filters = Route.useSearch();
    const coversQuery = useSuspenseQuery(orpc.admin.getMissingCovers.queryOptions({ input: filters }));

    return (
        <>
            <PageHeader
                title="Missing covers"
                eyebrowIcon={ImageOff}
                eyebrow="Administration"
                asideValue={formatNumber(coversQuery.data.total)}
                asideLabel={filters.search || filters.mediaType ? "Matching media" : "Missing covers"}
                description="Restore catalog covers by refreshing metadata, adding an image link, or uploading a file."
            />
            <MissingCoverDirectory
                filters={filters}
                data={coversQuery.data}
                onRefresh={coversQuery.refetch}
                isRefreshError={coversQuery.isError}
                isRefreshing={coversQuery.isFetching}
            />
        </>
    );
}
