import {orpc} from "@/client/rpc/client";
import {PanelLeftIcon} from "lucide-react";
import {Button} from "@/client/components/ui/button";
import {useEffect, useEffectEvent, useState} from "react";
import {useBreakpoint} from "@/client/hooks/use-breakpoint";
import {AdminSidebar} from "@/client/components/admin/AdminSidebar";
import {createFileRoute, notFound, Outlet} from "@tanstack/react-router";
import {AuthSessionSync} from "@/client/components/general/AuthSessionSync";


export const Route = createFileRoute("/_admin")({
    beforeLoad: async ({ context: { queryClient } }) => {
        const currentUser = await queryClient.query({ ...orpc.auth.getCurrentUser.queryOptions(), staleTime: "static" });
        if (!currentUser?.capabilities.enterAdminDashboard) {
            throw notFound();
        }
    },
    head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
    component: AdminLayout,
    pendingMs: 0,
});


function AdminLayout() {
    const isMobile = useBreakpoint("md");
    const [open, setOpen] = useState(true);
    const [openMobile, setOpenMobile] = useState(false);

    const toggleSidebar = () => {
        if (isMobile) setOpenMobile((prev) => !prev);
        else setOpen((prev) => !prev);
    };

    const onToggleSidebar = useEffectEvent(toggleSidebar);

    useEffect(() => {
        const handleKeyDown = (ev: KeyboardEvent) => {
            if (ev.key === "b" && (ev.metaKey || ev.ctrlKey)) {
                ev.preventDefault();
                onToggleSidebar();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    return (
        <>
            <AuthSessionSync/>
            <div className="flex min-h-svh w-full">
                <AdminSidebar
                    open={open}
                    isMobile={isMobile}
                    openMobile={openMobile}
                    onOpenMobileChange={setOpenMobile}
                />
                <main className="relative flex w-full min-w-0 flex-1 flex-col bg-background">
                    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 bg-background/95 px-4 backdrop-blur">
                        <Button size="icon-sm" variant="ghost" className="-ml-1" onClick={toggleSidebar}>
                            <PanelLeftIcon/>
                            <span className="sr-only">Toggle Sidebar</span>
                        </Button>
                    </header>
                    <div className="flex flex-col gap-4 p-4 pb-0">
                        <div className="mx-auto mb-30 flex w-full max-w-300 flex-col">
                            <Outlet/>
                        </div>
                    </div>
                </main>
            </div>
        </>
    );
}
