/// <reference types="vite/client"/>
import {QueryClient} from "@tanstack/react-query";
import {addSeo, addSeoLinks} from "@/client/utils/seo";
import {Toaster} from "@/client/components/ui/toast";
import {Navbar} from "@/client/components/navbar/Navbar";
import {useNProgress} from "@/client/hooks/use-nprogress";
import {NotFound} from "@/client/components/general/NotFound";
import {ReactQueryDevtools} from "@tanstack/react-query-devtools";
import {MobileNavigation} from "@/client/components/navbar/MobileNavigation";
import {AppShellSkeleton} from "@/client/components/general/AppShellSkeleton";
import {ConfirmDialogHost} from "@/client/components/general/ConfirmDialogHost";
import {authMethodsOptions, authOptions} from "@/client/rpc/queries";
import {createRootRouteWithContext, HeadContent, Outlet} from "@tanstack/react-router";


export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    context: () => ({
        authQueryOptions: authOptions,
        authMethodsQueryOptions: authMethodsOptions,
    }),
    head: () => ({
        links: addSeoLinks({ canonical: "/" }),
        meta: addSeo({
            canonical: "/",
            image: "/logo512.png",
            title: "MyLists - Track movies, series, anime, games, books and manga",
            description: "MyLists is your all-in-one platform to organize your favorite series, movies, games, anime, books and manga.",
        }),
    }),
    component: RootComponent,
    notFoundComponent: RootNotFound,
    pendingComponent: AppShellSkeleton,
});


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
            <HeadContent/>
            <Toaster/>
            <ConfirmDialogHost/>
            <Outlet/>

            {import.meta.env.DEV &&
                <ReactQueryDevtools
                    buttonPosition="bottom-left"
                />
            }
        </>
    );
}
