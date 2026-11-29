import {routeTree} from "@/routeTree.gen";
import {createRouter} from "@tanstack/react-router";
import {QueryClientProvider} from "@tanstack/react-query";
import {NotFound} from "@/lib/client/components/general/NotFound";
import {NavLoader} from "./lib/client/components/general/NavLoader";
import {createAppQueryClient} from "@/lib/client/react-query/query-client";
import {setupCoreRouterSsrQueryIntegration} from "@tanstack/router-ssr-query-core";
import {ErrorCatchBoundary} from "@/lib/client/components/general/ErrorCatchBoundary";


export function getRouter() {
    const queryClient = createAppQueryClient();

    const router = createRouter({
        routeTree,
        context: { queryClient },
        defaultPreload: false,
        defaultPreloadStaleTime: 0,
        defaultErrorComponent: ErrorCatchBoundary,
        defaultNotFoundComponent: NotFound,
        defaultPendingComponent: NavLoader,
        defaultPendingMs: 5000,
        defaultPendingMinMs: 200,
        scrollRestoration: true,
        defaultStructuralSharing: true,
        notFoundMode: "root",
        Wrap: ({ children }) => {
            return (
                <QueryClientProvider client={queryClient}>
                    {children}
                </QueryClientProvider>
            )
        },
    });

    // TanStack Start dev still do SSR on first load even when the app is
    // configured as SPA. Without this, queries filled on the server
    // are not hydrated into the client QueryClient, so route
    // guards don't work (like _public.tsx) in dev compared to prod.
    // In prod we are full SPA, so the SSR query stream is unnecessary
    // and can trigger stream lifetime cleanup warnings.
    if (import.meta.env.DEV) {
        setupCoreRouterSsrQueryIntegration({ router, queryClient });
    }

    return router;
}


declare module "@tanstack/react-router" {
    interface HistoryState {
        mobileSearchOpen?: boolean;
    }
}
