import {RPCLink} from "@orpc/client/fetch";
import {createORPCClient} from "@orpc/client";
import type {RouterClient} from "@orpc/server";
import type {AppRouter} from "@/server/rpc/router";
import {ImportJobStatus} from "@/shared/utils/enums";
import {keepPreviousData} from "@tanstack/react-query";
import {isImportJobActive} from "@/shared/utils/imports";
import {createTanstackQueryUtils} from "@orpc/tanstack-query";
import {dateFromUTCInput} from "@/shared/utils/formatting/date";


const link = new RPCLink({
    url: "/api/rpc",
    fetch: (url, init) => fetch(url, { ...init, credentials: "include" }),
});


export const rpc: RouterClient<AppRouter> = createORPCClient(link);


const skipGlobalInvalidation = { meta: { skipGlobalInvalidation: true } } as const;


const getImportJobPollInterval = (status: string, nextAttemptAt: string | null) => {
    if (!isImportJobActive(status)) return false;

    if (status === ImportJobStatus.QUEUED && nextAttemptAt) {
        const msUntilRetry = dateFromUTCInput(nextAttemptAt).getTime() - Date.now();
        if (Number.isFinite(msUntilRetry) && msUntilRetry > 0) {
            return Math.min(Math.max(msUntilRetry + 2_000, 5_000), 30_000);
        }
    }

    return 5_000;
};


export const orpc = createTanstackQueryUtils(rpc, {
    scoped: {
        auth: {
            getMethods: { queryOptions: { staleTime: Infinity, ...skipGlobalInvalidation } },
            getCurrentUser: { queryOptions: { staleTime: 10 * 60 * 1000, ...skipGlobalInvalidation } },
            getMcpConsentRequest: { queryOptions: { gcTime: 0, staleTime: 0, retry: false, ...skipGlobalInvalidation } },
        },
        activity: {
            getStats: { queryOptions: { staleTime: Infinity } },
            searchUserMedia: { queryOptions: { staleTime: 30 * 1000, ...skipGlobalInvalidation } },
        },
        admin: {
            readLogFile: { queryOptions: { staleTime: 5_000 } },
            listLogFiles: { queryOptions: { staleTime: 15_000 } },
            getImports: { queryOptions: { refetchInterval: 10_000 } },
            getImportIssues: { queryOptions: { refetchInterval: 10_000 } },
            getTasks: { queryOptions: { staleTime: Infinity, ...skipGlobalInvalidation } },
            checkAuth: { queryOptions: { gcTime: 0, staleTime: 0, ...skipGlobalInvalidation } },
        },
        imports: {
            getAll: {
                queryOptions: {
                    staleTime: 5_000,
                    refetchInterval: (query) => {
                        const activeJob = query.state.data?.find((job) => isImportJobActive(job.status));
                        return activeJob ? getImportJobPollInterval(activeJob.status, activeJob.nextAttemptAt) : false;
                    },
                },
            },
            getJob: {
                queryOptions: {
                    staleTime: 5_000,
                    refetchInterval: (query) => {
                        const job = query.state.data;
                        return job ? getImportJobPollInterval(job.status, job.nextAttemptAt) : false;
                    },
                },
            },
            getItems: { queryOptions: { staleTime: 5_000 } },
            searchCandidates: { queryOptions: { staleTime: 60_000 } },
        },
        lists: {
            getFilters: { queryOptions: { staleTime: Infinity } },
            searchFilters: { queryOptions: skipGlobalInvalidation },
            searchScopedFilters: { queryOptions: skipGlobalInvalidation },
        },
        media: {
            resolveExternal: { queryOptions: skipGlobalInvalidation },
            getReleaseCalendar: { queryOptions: { staleTime: 5 * 60 * 1000 } },
            checkGameHltb: { queryOptions: { staleTime: Infinity, ...skipGlobalInvalidation } },
            getGamePlatforms: { queryOptions: { staleTime: 10 * 60 * 1000, ...skipGlobalInvalidation } },
            getEditableDetails: { queryOptions: { gcTime: 0, staleTime: 0, ...skipGlobalInvalidation } },
            getTrends: { queryOptions: { meta: { errorToastMessage: "An error occurred fetching the trends." } } },
        },
        miniGames: {
            moviedle: {
                getSuggestions: { queryOptions: skipGlobalInvalidation },
                getLeaderboard: { queryOptions: { staleTime: 5 * 60 * 1000 } },
            },
        },
        profile: {
            getRandomPublic: { queryOptions: { refetchOnMount: "always", ...skipGlobalInvalidation } },
        },
        search: {
            commandPalette: {
                queryOptions: {
                    staleTime: 30 * 1000,
                    placeholderData: keepPreviousData,
                    ...skipGlobalInvalidation,
                },
            },
            gameAdvancedOptions: { queryOptions: { staleTime: 24 * 60 * 60 * 1000, ...skipGlobalInvalidation } },
            query: { queryOptions: (opts) => ({ ...opts, meta: { skipGlobalInvalidation: true, ...opts.meta } }) },
        },
        settings: {
            searchProfileCustom: { queryOptions: { staleTime: 60 * 1000 } },
        },
        social: {
            getNotificationsCount: {
                queryOptions: {
                    refetchInterval: 30 * 60 * 1000,
                    meta: {
                        skipGlobalInvalidation: true,
                        errorToastMessage: "An error occurred getting your notifications count.",
                    },
                },
            },
            getNotifications: {
                queryOptions: {
                    staleTime: 0,
                    meta: { errorToastMessage: "An error occurred fetching the notifications." },
                },
            },
            getTasteMatches: { queryOptions: { staleTime: 5 * 60 * 1000 } },
        },
        stats: {
            getYearRecap: { queryOptions: { staleTime: 5 * 60 * 1000 } },
            getYearRecapReleases: { queryOptions: { staleTime: 60 * 1000 } },
            generateYearRecapImage: {
                queryOptions: {
                    retry: false,
                    enabled: false,
                    staleTime: Infinity,
                    gcTime: 10 * 60 * 1000,
                    ...skipGlobalInvalidation,
                },
            },
        },
        userMedia: {
            getHistory: { queryOptions: { placeholderData: [] } },
        },
    },
});
