import {useEffect} from "react";
import {toast} from "@/lib/client/components/ui/toast";
import {authRedirectSearchSchema} from "@/lib/schemas/auth.schema";
import {authOptions} from "@/lib/client/react-query/query-options";
import {AUTH_REQUIRED_MESSAGE, getAuthState, isAuthenticatedAuthState} from "@/lib/utils/auth";
import {createFileRoute, Outlet, redirect} from "@tanstack/react-router";


export const Route = createFileRoute("/_main/_public")({
    validateSearch: authRedirectSearchSchema,
    beforeLoad: async ({ context: { queryClient }, search }) => {
        const currentUser = queryClient.getQueryData(authOptions.queryKey);
        const authState = getAuthState(currentUser);

        if (search.authExpired) {
            await queryClient.invalidateQueries({ queryKey: authOptions.queryKey });
            queryClient.clear();

            throw redirect({
                to: "/login",
                replace: true,
                search: { redirect: search.redirect, message: AUTH_REQUIRED_MESSAGE },
            });
        }

        if (currentUser && isAuthenticatedAuthState(authState)) {
            if (search.usernameNotice === "check") {
                throw redirect({
                    replace: true,
                    to: "/profile/$username",
                    params: { username: currentUser.name },
                    search: { usernameNotice: "assigned" },
                });
            }

            throw redirect({
                replace: true,
                href: search.redirect || `/profile/${currentUser.name}`,
            });
        }
    },
    component: PublicLayout,
});


function PublicLayout() {
    const navigate = Route.useNavigate();
    const { message } = Route.useSearch();

    useEffect(() => {
        if (!message) return;

        toast.add({ title: message, id: "auth-route-feedback", type: "warning" });
        void navigate({ to: ".", replace: true, unsafeRelative: "path", search: prev => ({ ...prev, message: undefined }) });
    }, [message, navigate]);

    return (
        <Outlet/>
    );
}
