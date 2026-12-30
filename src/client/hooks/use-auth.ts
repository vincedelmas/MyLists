import {orpc} from "@/client/rpc/client";
import authClient from "@/client/utils/auth-client";
import {useQueryClient, useSuspenseQuery} from "@tanstack/react-query";


export const useAuth = () => {
    const queryClient = useQueryClient();
    const authQueryOptions = orpc.auth.getCurrentUser.queryOptions();
    const currentUser = useSuspenseQuery(authQueryOptions).data;

    const refreshCurrentUser = async () => {
        await queryClient.invalidateQueries({ queryKey: authQueryOptions.queryKey });
    };

    const completeSignIn = (redirectTo: string) => {
        window.location.replace(redirectTo);
    };

    const clearSession = (redirectTo = "/") => {
        window.location.replace(redirectTo);
    };

    const signOut = async (redirectTo = "/") => {
        const { error } = await authClient.signOut();
        if (error) throw error;

        clearSession(redirectTo);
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
