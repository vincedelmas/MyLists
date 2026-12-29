import {orpc} from "@/client/rpc/client";
import authClient from "@/client/utils/auth-client";
import {useNavigate, useRouter} from "@tanstack/react-router";
import {hashKey, useQueryClient, useSuspenseQuery} from "@tanstack/react-query";


export const useAuth = () => {
    const router = useRouter();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const authQueryOptions = orpc.auth.getCurrentUser.queryOptions();
    const authQueryHash = hashKey(authQueryOptions.queryKey);

    const currentUser = useSuspenseQuery(authQueryOptions).data;

    const refreshCurrentUser = async () => {
        await queryClient.invalidateQueries({ queryKey: authQueryOptions.queryKey });
    };

    const clearApplicationData = async () => {
        await queryClient.cancelQueries({ predicate: (query) => query.queryHash !== authQueryHash });
        queryClient.removeQueries({ predicate: (query) => query.queryHash !== authQueryHash });
    };

    const completeSignIn = async (redirectTo: string) => {
        const signedInUser = await queryClient.query({ ...authQueryOptions, staleTime: 0 });
        if (!signedInUser) throw new Error("The session could not be loaded after sign-in.");

        await clearApplicationData();
        await navigate({ href: redirectTo, replace: true });
        await router.invalidate();

        return signedInUser;
    };

    const clearSession = async (redirectTo = "/") => {
        queryClient.setQueryData(authQueryOptions.queryKey, null);
        await clearApplicationData();
        await navigate({ href: redirectTo, replace: true });
        await router.invalidate();
    };

    const signOut = async (redirectTo = "/") => {
        const { error } = await authClient.signOut();
        if (error) throw error;

        await clearSession(redirectTo);
    };

    const actions = { clearSession, completeSignIn, refreshCurrentUser, signOut };

    if (currentUser) {
        return {
            ...actions,
            currentUser,
            isAnonymous: false as const,
        };
    }

    return {
        ...actions,
        currentUser: null,
        isAnonymous: true as const,
    };
};
