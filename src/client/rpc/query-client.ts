import {captureEvent} from "@/client/utils/analytics";
import type {ApiProviderType} from "@/shared/utils/enums";
import {toast} from "@/client/components/ui/toast";
import {
    AdminAuthRequiredError,
    AuthRequiredError,
    RpcNotFoundError,
    RpcValidationError,
    SessionExpiredError,
} from "@/shared/schemas/rpc-errors.schema";
import type {UnlockedAchievementToast} from "@/shared/types/achievements.types";
import {authOptions} from "@/client/rpc/queries/auth.options";
import {DEFAULT_ERROR_MESSAGE, DEFAULT_NOT_FOUND_MESSAGE} from "@/shared/utils/constants";
import {MutationCache, QueryCache, QueryClient, type QueryClientConfig} from "@tanstack/react-query";
import {enqueueAchievementToasts, invalidateAchievementQueries} from "@/client/utils/achievement-toasts";


type MutationInvalidationMode = "active" | "background" | "none";
type AuthRedirectError = InstanceType<typeof SessionExpiredError> | InstanceType<typeof AdminAuthRequiredError>;


interface AppQueryClientOptions {
    defaultOptions?: QueryClientConfig["defaultOptions"];
    onAuthError?: (error: AuthRedirectError) => void;
}


const DEFAULT_STALE_TIME_MS = 2 * 60 * 1000;

const EXCLUDED_INVALIDATION_ROOTS = new Set([
    "currentUser",
    "authMethods",
    "notification-counts",
    "navSearch",
    "commandPalette",
    "advancedSearchOptions",
    "gameHltb",
    "gameCompatiblePlatforms",
    "activity-user-media-search",
    "mediadleSuggestions",
    "mediaFilterSearch",
    "mcp-consent",
    "editDetails",
    "media-details",
    "year-recap-image",
]);


export const invalidateAppQueries = (queryClient: QueryClient, options?: { refetchType?: "active" | "none" }) => {
    return queryClient.invalidateQueries({
        refetchType: options?.refetchType ?? "active",
        predicate: (query) => {
            const root = String(query.queryKey[0]);

            if (EXCLUDED_INVALIDATION_ROOTS.has(root)) return false;
            if (root === "admin" && query.queryKey[1] === "tasks" && query.queryKey.length === 2) return false;

            return !(root === "profile" && query.queryKey[1] === "random-public");
        },
    });
};


export const createAppQueryClient = (options?: AppQueryClientOptions) => {
    const handleAuthError = (error: unknown) => {
        if (error instanceof SessionExpiredError || error instanceof AdminAuthRequiredError) {
            options?.onAuthError?.(error);
            return true;
        }
        return false;
    };

    const queryClient = new QueryClient({
        queryCache: new QueryCache({
            onError: (error, query) => {
                if (handleAuthError(error)) return;

                // QueryCache fires once per failed request, even with multiple search observers.
                if (query.meta?.searchAnalytics && !(error instanceof AuthRequiredError)) {
                    captureEvent("search_failed", query.meta.searchAnalytics);
                }

                if (query.meta?.errorToastMessage) {
                    toast.add({ title: query.meta.errorToastMessage, type: "error", priority: "high" });
                }
            },
        }),
        mutationCache: new MutationCache({
            onError: (error, _variables, _context, mutation) => {
                if (handleAuthError(error) || mutation.meta?.noErrorToast || error instanceof RpcValidationError) {
                    return;
                }

                if (error instanceof RpcNotFoundError) {
                    toast.add({ title: DEFAULT_NOT_FOUND_MESSAGE, type: "error", priority: "high" });
                    return;
                }

                toast.add({ title: error.message || DEFAULT_ERROR_MESSAGE, type: "error", priority: "high" });
            },
            onSuccess: async (data, _variables, _context, mutation) => {
                if (mutation.meta?.successToastMessage) {
                    toast.add({ title: mutation.meta.successToastMessage, type: "success" });
                }

                const mode = mutation.meta?.invalidation ?? "background";

                if (
                    data
                    && typeof data === "object"
                    && "unlockedAchievements" in data
                    && Array.isArray(data.unlockedAchievements)
                    && data.unlockedAchievements.length > 0
                ) {
                    const currentUserId = queryClient.getQueryData(authOptions.queryKey)?.id;
                    enqueueAchievementToasts(data.unlockedAchievements as UnlockedAchievementToast[], 0, currentUserId);
                    if (mode !== "active") {
                        invalidateAchievementQueries(queryClient);
                    }
                }

                if (mode !== "none") {
                    await invalidateAppQueries(queryClient, { refetchType: mode === "active" ? "active" : "none" });
                }
            },
        }),
        defaultOptions: {
            mutations: options?.defaultOptions?.mutations,
            queries: {
                retry: false,
                refetchOnWindowFocus: false,
                staleTime: DEFAULT_STALE_TIME_MS,
                ...options?.defaultOptions?.queries,
            },
        },
    });

    return queryClient;
};


declare module "@tanstack/react-query" {
    interface Register {
        queryMeta: {
            searchAnalytics?: { provider: ApiProviderType; page: number; advanced_filter_count: number };
            errorToastMessage?: string;
        };
        mutationMeta: {
            noErrorToast?: boolean;
            successToastMessage?: string;
            invalidation?: MutationInvalidationMode;
        };
    }
}
