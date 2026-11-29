import {routeTree} from "@/routeTree.gen";
import {createRouter} from "@tanstack/react-router";
import {QueryClientProvider} from "@tanstack/react-query";
import {NotFound} from "@/lib/client/components/general/NotFound";
import {NavLoader} from "./lib/client/components/general/NavLoader";
import {createAppQueryClient} from "@/lib/client/react-query/query-client";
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

    return router;
}


declare module "@tanstack/react-router" {
    interface HistoryState {
        mobileSearchOpen?: boolean;
    }
}
