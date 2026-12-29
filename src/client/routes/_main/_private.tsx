import {orpc} from "@/client/rpc/client";
import {useAuth} from "@/client/hooks/use-auth";
import {AUTH_REQUIRED_MESSAGE} from "@/shared/utils/auth";
import {createFileRoute, Outlet, redirect} from "@tanstack/react-router";


export const Route = createFileRoute("/_main/_private")({
    beforeLoad: async ({ context: { queryClient }, location }) => {
        const currentUser = queryClient.getQueryData(orpc.auth.getCurrentUser.queryKey());

        if (!currentUser) {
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
