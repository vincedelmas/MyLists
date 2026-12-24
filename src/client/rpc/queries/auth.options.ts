import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const authOptions = queryOptions({
    queryKey: ["currentUser"],
    queryFn: () => rpc.auth.getCurrentUser(),
    staleTime: 10 * 60 * 1000,
});


export const authMethodsOptions = queryOptions({
    queryKey: ["authMethods"],
    queryFn: () => rpc.auth.getMethods(),
    staleTime: Infinity,
});


export const connectedAppsOptions = queryOptions({
    queryKey: ["connected-apps"],
    queryFn: () => rpc.auth.getConnectedApps(),
});


export const mcpConsentRequestOptions = (oauthQuery: string) => queryOptions({
    queryKey: ["mcp-consent", oauthQuery],
    queryFn: () => rpc.auth.getMcpConsentRequest({ oauthQuery }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
});
