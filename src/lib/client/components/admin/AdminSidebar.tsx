import {cn} from "@/lib/utils/classnames";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Link, useRouterState} from "@tanstack/react-router";
import {Separator} from "@/lib/client/components/ui/separator";
import {Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle} from "@/lib/client/components/ui/sheet";
import {
    Archive,
    ArrowLeft,
    BookCheck,
    CircleX,
    FolderKanban,
    History,
    Home,
    ImageOff,
    ListCheck,
    Play,
    Radio,
    RefreshCw,
    Settings,
    Upload,
    UserRoundX,
    Users
} from "lucide-react";


const navigation = [
    {
        title: "Overview", items: [
            { title: "Dashboard", to: "/admin/overview", icon: Home },
            { title: "Media activity", to: "/admin/media-overview", icon: Play },
            { title: "Lists activity", to: "/admin/collections-overview", icon: FolderKanban },
        ]
    },
    {
        title: "Users & community", items: [
            { title: "Users", to: "/admin/users", icon: Users },
            { title: "Inactive accounts", to: "/admin/inactive-accounts", icon: UserRoundX },
        ]
    },
    {
        title: "Media catalog", items: [
            { title: "Missing covers", to: "/admin/missing-covers", icon: ImageOff },
            { title: "Book curation", to: "/admin/book-curation", icon: BookCheck },
            { title: "Update history", to: "/admin/history", icon: History },
            { title: "Metadata refreshes", to: "/admin/media-refresh", icon: RefreshCw },
        ]
    },
    {
        title: "Operations", items: [
            { title: "Tasks", to: "/admin/admin-tasks", icon: ListCheck },
            { title: "Task archive", to: "/admin/archived-tasks", icon: Archive },
            { title: "Imports", to: "/admin/imports", icon: Upload },
        ]
    },
    {
        title: "Monitoring", items: [
            { title: "API requests", to: "/admin/api-monitoring", icon: Radio },
            { title: "Application logs", to: "/admin/error-logs", icon: CircleX },
        ]
    },
] as const;


const menuLinkClass = "flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm " +
    "ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground " +
    "focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground " +
    "data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground " +
    "[&_svg]:size-4 [&_svg]:shrink-0";


interface AdminSidebarProps {
    open: boolean;
    isMobile: boolean;
    openMobile: boolean;
    onOpenMobileChange: (open: boolean) => void;
}


export function AdminSidebar({ open, isMobile, openMobile, onOpenMobileChange }: AdminSidebarProps) {
    const { currentUser } = useAuth();
    const pathname = useRouterState({ select: state => state.location.pathname });

    if (!currentUser) return null;

    const closeMobile = () => {
        if (isMobile) onOpenMobileChange(false);
    };

    const content = (
        <>
            <div className="flex flex-col gap-2 p-2">
                <div className="flex items-center gap-3 px-2 py-2">
                    <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
                        <Settings className="size-4"/>
                    </div>
                    <div className="font-semibold">
                        Administration
                    </div>
                </div>
            </div>
            <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-auto">
                {navigation.map(group =>
                    <div key={group.title} className="relative flex w-full min-w-0 flex-col p-2">
                        <div className="flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-sidebar-foreground/70">
                            {group.title}
                        </div>
                        <ul className="flex w-full min-w-0 flex-col">
                            {group.items.map(item =>
                                <li key={item.to}>
                                    <Link
                                        to={item.to}
                                        onClick={closeMobile}
                                        className={menuLinkClass}
                                        data-active={pathname === item.to ? "" : undefined}
                                    >
                                        <item.icon/>
                                        <span className="truncate">{item.title}</span>
                                    </Link>
                                </li>
                            )}
                        </ul>
                    </div>
                )}
            </div>
            <Separator className="mx-2 w-auto bg-sidebar-border"/>
            <div className="flex flex-col gap-2 p-2">
                <Link to="/" onClick={closeMobile} className={menuLinkClass}>
                    <ArrowLeft/>
                    <span className="truncate">Back to MyLists</span>
                </Link>
            </div>
        </>
    );

    if (isMobile) {
        return (
            <Sheet open={openMobile} onOpenChange={onOpenMobileChange}>
                <SheetContent side="left" showCloseButton={false} className="gap-0 bg-sidebar p-0 text-sidebar-foreground data-[side=left]:w-72">
                    <SheetHeader className="sr-only">
                        <SheetTitle>Sidebar</SheetTitle>
                        <SheetDescription>Displays the mobile sidebar.</SheetDescription>
                    </SheetHeader>
                    <div className="flex h-full w-full flex-col">
                        {content}
                    </div>
                </SheetContent>
            </Sheet>
        );
    }

    return (
        <div className="hidden text-sidebar-foreground md:block">
            <div className={cn("relative bg-transparent transition-[width] duration-200 ease-linear", open ? "w-64" : "w-0")}/>
            <aside
                className={cn(
                    "fixed inset-y-0 z-10 flex h-svh w-64 flex-col border-r bg-sidebar transition-[left] duration-200 ease-linear",
                    open ? "left-0" : "-left-64",
                )}
            >
                {content}
            </aside>
        </div>
    );
}
