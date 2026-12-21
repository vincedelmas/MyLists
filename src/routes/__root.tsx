/// <reference types="vite/client"/>
import React from "react";
import appCSS from "@/styles.css?url";
import {QueryClient} from "@tanstack/react-query";
import {addSeo, addSeoLinks} from "@/lib/client/seo";
import {Toaster} from "@/lib/client/components/ui/toast";
import {Navbar} from "@/lib/client/components/navbar/Navbar";
import {useNProgress} from "@/lib/client/hooks/use-nprogress";
import {NotFound} from "@/lib/client/components/general/NotFound";
import {ReactQueryDevtools} from "@tanstack/react-query-devtools";
import {MobileNavigation} from "@/lib/client/components/navbar/MobileNavigation";
import {AppShellSkeleton} from "@/lib/client/components/general/AppShellSkeleton";
import {ConfirmDialogHost} from "@/lib/client/components/confirm/ConfirmDialogHost";
import {authMethodsOptions, authOptions} from "@/lib/client/react-query/query-options";
import {ClientOnly, createRootRouteWithContext, HeadContent, Outlet, Scripts} from "@tanstack/react-router";


export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    context: () => ({
        authQueryOptions: authOptions,
        authMethodsQueryOptions: authMethodsOptions,
    }),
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
    notFoundComponent: RootNotFound,
    pendingComponent: AppShellSkeleton,
});


function RootShell({ children }: { children: React.ReactNode }) {
    return (
        // Browser extensions can add attributes to <html> before React hydrates it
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


function RootNotFound() {
    return (
        <>
            <Navbar/>
            <NotFound/>
            <MobileNavigation/>
        </>
    );
}


function RootComponent() {
    useNProgress();

    return (
        <>
            <Toaster/>
            <ConfirmDialogHost/>
            <ClientOnly fallback={<AppShellSkeleton/>}>
                <Outlet/>
            </ClientOnly>

            {import.meta.env.DEV &&
                <ReactQueryDevtools
                    buttonPosition="bottom-left"
                />
            }
        </>
    );
}
