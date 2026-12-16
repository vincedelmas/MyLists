import {useAuth} from "@/lib/client/hooks/use-auth";
import {authOptions} from "@/lib/client/react-query/query-options";
import {AUTH_REQUIRED_MESSAGE, getAuthState, isAuthenticatedAuthState} from "@/lib/utils/auth";
import {createFileRoute, Outlet, redirect} from "@tanstack/react-router";


export const Route = createFileRoute("/_main/_private")({
    beforeLoad: async ({ context: { queryClient }, location }) => {
        const currentUser = queryClient.getQueryData(authOptions.queryKey);
        const authState = getAuthState(currentUser);

        if (!isAuthenticatedAuthState(authState)) {
            throw redirect({
                to: "/login",
                replace: true,
                search: { redirect: location.href, message: AUTH_REQUIRED_MESSAGE },
            });
        }
    },
    component: PrivateLayout,
});


function PrivateLayout() {
    const { isAnonymous } = useAuth();
    return isAnonymous ? null : <Outlet/>;
}
