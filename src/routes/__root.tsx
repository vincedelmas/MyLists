/// <reference types="vite/client"/>
import React from "react";
import appCSS from "@/styles.css?url";
import {QueryClient} from "@tanstack/react-query";
import {addSeo, addSeoLinks} from "@/lib/client/seo";
import {Toaster} from "@/lib/client/components/ui/toast";
import {Navbar} from "@/lib/client/components/navbar/Navbar";
import {Footer} from "@/lib/client/components/general/Footer";
import {useNProgress} from "@/lib/client/hooks/use-nprogress";
import {ReactQueryDevtools} from "@tanstack/react-query-devtools";
import {TooltipProvider} from "@/lib/client/components/ui/tooltip";
import {NavLoader} from "@/lib/client/components/general/NavLoader";
import {PwaNavControls} from "@/lib/client/components/general/PwaNavControls";
import {AuthSessionSync} from "@/lib/client/components/general/AuthSessionSync";
import {PostHogAuthSync} from "@/lib/client/components/general/PostHogAuthSync";
import {MobileNavigation} from "@/lib/client/components/navbar/MobileNavigation";
import {ConfirmDialogHost} from "@/lib/client/components/confirm/ConfirmDialogHost";
import {FeatureVoteLink} from "@/lib/client/components/feature-votes/FeatureVoteLink";
import {authMethodsOptions, authOptions} from "@/lib/client/react-query/query-options";
import {AchievementToastHost} from "@/lib/client/components/achievements/AchievementToastHost";
import {createRootRouteWithContext, HeadContent, Outlet, Scripts} from "@tanstack/react-router";
import {YearRecapReleaseRibbon} from "@/lib/client/components/year-recap/YearRecapReleaseRibbon";


export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    context: () => ({
        authQueryOptions: authOptions,
        authMethodsQueryOptions: authMethodsOptions,
    }),
    beforeLoad: async ({ context }) => {
        await Promise.all([
            context.queryClient.query({ ...context.authQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.authMethodsQueryOptions, staleTime: "static" }),
        ]);
    },
    head: () => ({
        links: [
            { rel: "stylesheet", href: appCSS },
            { rel: "icon", href: "/favicon.ico" },
            { rel: "manifest", href: "/manifest.json" },
            ...addSeoLinks({ canonical: "/" }),
        ],
        meta: [
            { charSet: "utf-8" },
            { name: "color-scheme", content: "dark" },
            { name: "theme-color", content: "#0d0d0d" },
            { name: "viewport", content: "width=device-width, initial-scale=1" },
            ...addSeo({
                canonical: "/",
                image: "/logo512.png",
                title: "MyLists - Track movies, series, anime, games, books and manga",
                description: "MyLists is your all-in-one platform to organize your favorite series, movies, games, anime, books and manga.",
            }),
        ],
    }),
    component: RootComponent,
    shellComponent: RootShell,
    pendingComponent: AppShellSkeleton,
});


function RootShell({ children }: { children: React.ReactNode }) {
    return (
        // Browser extensions can add attributes to <html> before React hydrates it.
        <html lang="en" className="dark" data-theme="dark" style={{ colorScheme: "dark" }} suppressHydrationWarning>
        <head>
            <HeadContent/>
        </head>
        <body>
        {children}
        <Scripts/>
        </body>
        </html>
    );
}


function AppShellSkeleton() {
    return (
        <>
            <nav aria-hidden="true" className="sticky top-0 z-50 w-full bg-background border-b">
                <div className="max-w-7xl mx-auto px-4 md:px-8">
                    <div className="flex items-center justify-between h-16 gap-4">
                        <div className="flex shrink-0 items-center gap-2">
                            <img alt="" className="size-5" src="/logo192.png"/>
                            <span className="text-xl font-bold text-foreground block tracking-tight max-sm:hidden">
                                MyLists
                            </span>
                        </div>

                        <div className="flex-1 max-w-md max-lg:hidden">
                            <div className="h-9 w-full rounded-md bg-muted/50 animate-pulse"/>
                        </div>

                        <div className="flex items-center gap-4 max-lg:hidden">
                            <div className="h-4 w-20 rounded bg-muted/50 animate-pulse"/>
                            <div className="h-4 w-11 rounded bg-muted/50 animate-pulse"/>
                            <div className="h-4 w-12 rounded bg-muted/50 animate-pulse"/>
                        </div>

                        <div className="flex items-center gap-2">
                            <div className="h-8 w-20 rounded-md bg-muted/50 animate-pulse max-sm:hidden"/>
                            <div className="size-9 rounded-full bg-muted/50 animate-pulse"/>
                        </div>
                    </div>
                </div>
            </nav>

            <main className="w-full max-w-7xl mx-auto px-8 max-sm:px-2">
                <NavLoader/>
            </main>

            <Footer/>

            <div aria-hidden="true" className="h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden"/>
            <div
                aria-hidden="true"
                className="fixed inset-x-0 bottom-0 z-50 flex h-16 items-center justify-around border-t bg-background px-2
                pb-[env(safe-area-inset-bottom)] lg:hidden"
            >
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
                <div className="h-8 w-12 rounded-md bg-muted/40 animate-pulse"/>
            </div>
        </>
    );
}


function RootComponent() {
    useNProgress();

    return (
        <>
            <TooltipProvider>
                <PostHogAuthSync/>
                <AuthSessionSync/>
                <Toaster/>
                <AchievementToastHost/>
                <ConfirmDialogHost/>
                <YearRecapReleaseRibbon/>
                <Navbar/>
                <Outlet/>
                <Footer/>
                <FeatureVoteLink/>
                <PwaNavControls/>
                <MobileNavigation/>
            </TooltipProvider>

            {import.meta.env.DEV &&
                <ReactQueryDevtools
                    buttonPosition="bottom-left"
                />
            }
        </>
    );
}
