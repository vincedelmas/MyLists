import React from "react";
import {authOptions} from "@/lib/client/react-query/query-options";
import {AdminSidebar} from "@/lib/client/components/admin/AdminSidebar";
import {createFileRoute, notFound, Outlet} from "@tanstack/react-router";
import {SidebarInset, SidebarProvider, SidebarTrigger} from "@/lib/client/components/ui/sidebar";


export const Route = createFileRoute("/_admin")({
    beforeLoad: ({ context: { queryClient } }) => {
        const currentUser = queryClient.getQueryData(authOptions.queryKey);
        if (!currentUser?.capabilities.enterAdminDashboard) {
            throw notFound();
        }
    },
    head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
    component: AdminLayout,
});


function AdminLayout() {
    return (
        <SidebarProvider>
            <AdminSidebar/>
            <SidebarInset className="min-w-0">
                <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
                    <SidebarTrigger className="-ml-1"/>
                </header>
                <div className="flex flex-col gap-4 p-4 pb-0">
                    <Outlet/>
                </div>
            </SidebarInset>
        </SidebarProvider>
    );
}
