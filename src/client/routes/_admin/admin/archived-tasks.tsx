import {orpc} from "@/client/rpc/client";
import {Archive} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {PageHeader} from "@/client/components/general/PageHeader";
import {TaskArchive} from "@/client/components/admin/tasks/TaskArchive";


export const Route = createFileRoute("/_admin/admin/archived-tasks")({
    loader: ({ context: { queryClient } }) => {
        return queryClient.query({ ...orpc.admin.getArchivedTasks.queryOptions(), staleTime: "static" });
    },
    component: AdminArchivedTasksPage,
});


function AdminArchivedTasksPage() {
    const archivedTasks = useSuspenseQuery(orpc.admin.getArchivedTasks.queryOptions()).data;

    return (
        <>
            <PageHeader
                title="Task archive"
                eyebrowIcon={Archive}
                eyebrow="Administration"
                asideLabel="Archived runs"
                asideValue={formatNumber(archivedTasks.length)}
                description="Review task outcomes, timings, logs, and step details."
            />
            <TaskArchive
                tasks={archivedTasks}
            />
        </>
    );
}
