import {routeTree} from "@/client/routeTree.gen";
import {createRouter} from "@tanstack/react-router";
import {QueryClientProvider} from "@tanstack/react-query";
import {setRpcAuthHandlers} from "@/client/rpc/client";
import {authOptions} from "@/client/rpc/queries/auth.options";
import {NavLoader} from "@/client/components/general/NavLoader";
import {TooltipProvider} from "@/client/components/ui/tooltip";
import {createAppQueryClient} from "@/client/rpc/query-client";
import {ErrorCatchBoundary} from "@/client/components/general/ErrorCatchBoundary";


export function getRouter() {
    const queryClient = createAppQueryClient();

    const router = createRouter({
        routeTree,
        context: { queryClient },
        defaultPreload: false,
        defaultPreloadStaleTime: 0,
        defaultErrorComponent: ErrorCatchBoundary,
        defaultPendingComponent: NavLoader,
        defaultPendingMs: 5000,
        defaultPendingMinMs: 200,
        scrollRestoration: true,
        defaultStructuralSharing: true,
        notFoundMode: "root",
        Wrap: ({ children }) => {
            return (
                <QueryClientProvider client={queryClient}>
                    <TooltipProvider>
                        {children}
                    </TooltipProvider>
                </QueryClientProvider>
            );
        },
    });

    setRpcAuthHandlers({
        onSessionExpired: () => {
            queryClient.setQueryData(authOptions.queryKey, null);
            const { pathname, href } = router.state.location;
            if (pathname !== "/login") {
                void router.navigate({
                    to: "/login",
                    replace: true,
                    search: { authExpired: true, redirect: href },
                });
            }
        },
        onAdminAuthRequired: () => {
            queryClient.removeQueries({ queryKey: ["admin"], exact: false });
            if (router.state.location.pathname !== "/admin") {
                void router.navigate({ to: "/admin", replace: true });
            }
        },
    });

    return router;
}


declare module "@tanstack/react-router" {
    interface Register {
        router: ReturnType<typeof getRouter>;
    }

    interface HistoryState {
        mobileSearchOpen?: boolean;
    }
}
