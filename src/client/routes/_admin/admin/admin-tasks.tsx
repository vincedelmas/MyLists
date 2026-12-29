import {orpc} from "@/client/rpc/client";
import {ListTodo} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {PageHeader} from "@/client/components/general/PageHeader";
import {TaskDirectory} from "@/client/components/admin/tasks/TaskDirectory";


export const Route = createFileRoute("/_admin/admin/admin-tasks")({
    loader: ({ context: { queryClient } }) => {
        return queryClient.query({ ...orpc.admin.getTasks.queryOptions(), staleTime: "static" });
    },
    component: AdminTasksPage,
});


function AdminTasksPage() {
    const tasks = useSuspenseQuery(orpc.admin.getTasks.queryOptions()).data;

    return (
        <>
            <PageHeader
                title="Tasks"
                eyebrowIcon={ListTodo}
                eyebrow="Administration"
                asideLabel="Available tasks"
                asideValue={formatNumber(tasks.length)}
                description="Run maintenance jobs and configure background tasks."
            />
            <TaskDirectory
                tasks={tasks}
            />
        </>
    );
}
