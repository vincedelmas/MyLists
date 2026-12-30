import {orpc} from "@/client/rpc/client";
import {Terminal} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/client/components/general/PageHeader";
import {RuntimeLogBrowser} from "@/client/components/admin/runtime-logs/RuntimeLogBrowser";


export const Route = createFileRoute("/_admin/admin/error-logs")({
    loader: ({ context: { queryClient } }) => {
        return queryClient.query({ ...orpc.admin.listLogFiles.queryOptions(), staleTime: "static" });
    },
    component: AdminRuntimeLogsPage,
});


function AdminRuntimeLogsPage() {
    const filesQuery = useSuspenseQuery(orpc.admin.listLogFiles.queryOptions());

    return (
        <>
            <PageHeader
                title="Runtime logs"
                eyebrowIcon={Terminal}
                asideLabel="Log files"
                eyebrow="Administration"
                asideValue={filesQuery.data.length}
                description="Inspect application logs, filter by severity, and read error details."
            />
            <RuntimeLogBrowser
                files={filesQuery.data}
                onRefreshFiles={filesQuery.refetch}
                isFilesRefreshError={filesQuery.isError}
                isRefreshingFiles={filesQuery.isFetching}
            />
        </>
    );
}
