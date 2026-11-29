import {routeTree} from "@/routeTree.gen";
import {captureEvent} from "@/lib/client/analytics";
import {createRouter} from "@tanstack/react-router";
import type {ApiProviderType} from "@/lib/utils/enums";
import {toast} from "@/lib/client/components/ui/toast";
import {NotFound} from "@/lib/client/components/general/NotFound";
import {NavLoader} from "./lib/client/components/general/NavLoader";
import {FormattedError, ValidationError} from "@/lib/utils/error-classes";
import {authOptions} from "@/lib/client/react-query/query-options";
import type {UnlockedAchievementToast} from "@/lib/types/achievements.types";
import {enqueueAchievementToasts, invalidateAchievementQueries} from "@/lib/client/achievements/achievement-toasts";
import {setupCoreRouterSsrQueryIntegration} from "@tanstack/router-ssr-query-core";
import {ErrorCatchBoundary} from "@/lib/client/components/general/ErrorCatchBoundary";
import {DEFAULT_ERROR_MESSAGE, DEFAULT_NOT_FOUND_MESSAGE} from "@/lib/utils/constants";
import {MutationCache, QueryCache, QueryClient, QueryClientProvider} from "@tanstack/react-query";


export function getRouter() {
    const queryClient = new QueryClient({
        queryCache: new QueryCache({
            onError: async (error, query) => {
                // QueryCache fires once per failed request, even with multiple search observers.
                if (query.meta?.searchAnalytics && !(error instanceof FormattedError && error.args?.code === "authentication_required")) {
                    captureEvent("search_failed", query.meta.searchAnalytics);
                }

                if (query?.meta?.errorToastMessage) {
                    toast.add({ title: query.meta.errorToastMessage, type: "error", priority: "high" });
                }
            },
        }),
        mutationCache: new MutationCache({
            onError: async (error, _variables, _context, mutation) => {
                if (mutation.meta?.noErrorToast || error instanceof ValidationError) return;

                if ("isNotFound" in error && error.isNotFound) {
                    toast.add({ title: DEFAULT_NOT_FOUND_MESSAGE, type: "error", priority: "high" });
                    return;
                }

                toast.add({ title: error.message || DEFAULT_ERROR_MESSAGE, type: "error", priority: "high" });
            },
            onSuccess: (data, _variables, _context, mutation) => {
                if (mutation?.meta?.successToastMessage) {
                    toast.add({ title: mutation.meta.successToastMessage, type: "success" });
                }

                if (
                    data
                    && typeof data === "object"
                    && "unlockedAchievements" in data
                    && Array.isArray(data.unlockedAchievements)
                ) {
                    if (data.unlockedAchievements.length > 0) {
                        const currentUserId = queryClient.getQueryData(authOptions.queryKey)?.id;
                        enqueueAchievementToasts(data.unlockedAchievements as UnlockedAchievementToast[], 0, currentUserId);
                        invalidateAchievementQueries(queryClient);
                    }
                    else {
                        void queryClient.invalidateQueries({ queryKey: ["achievementPage"], refetchType: "none" });
                    }
                }
            }
        }),
        defaultOptions: {
            queries: {
                retry: false,
                staleTime: 2 * 1000,
                refetchOnWindowFocus: false,
            },
        },
    });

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


declare module "@tanstack/react-query" {
    interface Register {
        queryMeta: {
            searchAnalytics?: { provider: ApiProviderType; page: number; advanced_filter_count: number },
            errorToastMessage?: string,
        },
        mutationMeta: {
            noErrorToast?: boolean,
            successToastMessage?: string,
        }
    }
}
