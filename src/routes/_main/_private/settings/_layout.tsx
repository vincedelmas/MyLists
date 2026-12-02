import {useAuth} from "@/lib/client/hooks/use-auth";
import {buttonVariants} from "@/lib/client/components/ui/button";
import {createFileRoute, Link, Outlet} from "@tanstack/react-router";
import {ArrowUpRight, BookOpenCheck, Settings2} from "lucide-react";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {SETTINGS_NAV_GROUPS} from "@/lib/client/components/user-settings/settings-nav";


export const Route = createFileRoute("/_main/_private/settings/_layout")({
    component: SettingsLayout,
    head: () => ({ meta: [{ title: "Settings - MyLists" }] }),
});


function SettingsLayout() {
    const { currentUser } = useAuth();

    return (
        <div className="mb-10 flex flex-col pt-8">
            <PageHeader
                title="Settings"
                eyebrow="Your account"
                eyebrowIcon={Settings2}
                description="Manage your profile, media lists, data, and account security."
                action={
                    <Link
                        to="/profile/$username"
                        params={{ username: currentUser!.name }}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                        View profile
                        <ArrowUpRight data-icon="inline-end" aria-hidden="true"/>
                    </Link>
                }
            />

            <div className="grid w-full min-w-0 gap-6 pt-6 md:grid-cols-[14.5rem_minmax(0,1fr)] lg:gap-10">
                <aside className="sticky top-16 z-10 min-w-0 self-start bg-background/95 pt-2 backdrop-blur-sm md:top-24 md:pt-0">
                    <nav
                        aria-label="Settings sections"
                        className="flex gap-1.5 overflow-x-auto border-b pb-3 scrollbar-thin md:flex-col md:gap-5 md:overflow-visible
                        md:border-b-0 md:border-r md:pb-0 md:pr-5"
                    >
                        {SETTINGS_NAV_GROUPS.map((group) => (
                            <div key={group.title} className="flex shrink-0 gap-1.5 md:flex-col md:gap-0.5">
                                <span className="hidden px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-widest
                                text-muted-foreground md:block">
                                    {group.title}
                                </span>
                                {group.items.map((item) => {
                                    const Icon = item.icon;

                                    return (
                                        <Link
                                            to={item.to}
                                            key={item.id}
                                            activeOptions={{ exact: false, includeSearch: false }}
                                            activeProps={{ className: "border-brand/35 bg-brand/10 text-foreground" }}
                                            inactiveProps={{ className: "border-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground" }}
                                            className="group flex shrink-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm
                                            font-medium transition-colors focus-visible:outline-none focus-visible:ring-2
                                            focus-visible:ring-brand/40 md:w-full"
                                        >
                                            <Icon className="size-4 shrink-0 transition-colors group-aria-[current=page]:text-brand"/>
                                            <span className="whitespace-nowrap">
                                                {item.label}
                                            </span>
                                        </Link>
                                    );
                                })}
                            </div>
                        ))}

                        <div className="flex shrink-0 items-center md:border-t md:pt-4">
                            <Link
                                to="/walkthrough/search-media"
                                className="flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-muted-foreground
                                transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2
                                focus-visible:ring-brand/40 md:w-full"
                            >
                                <BookOpenCheck className="size-4 shrink-0"/>
                                <span className="whitespace-nowrap">
                                    Replay walkthrough
                                </span>
                                <ArrowUpRight className="ml-auto hidden size-3.5 shrink-0 opacity-60 md:block"/>
                            </Link>
                        </div>
                    </nav>
                </aside>

                <div className="w-full min-w-0 max-w-4xl">
                    <Outlet/>
                </div>
            </div>
        </div>
    );
}
