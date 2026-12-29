import {orpc} from "@/client/rpc/client";
import {useSuspenseQuery} from "@tanstack/react-query";
import {searchValidator} from "@/shared/schemas/common.schema";
import {createFileRoute, Outlet} from "@tanstack/react-router";
import {ProfileHeader} from "@/client/components/user-profile/ProfileHeader";


export const Route = createFileRoute("/_main/_viewer/profile/$username/_header")({
    validateSearch: searchValidator((raw) => ({
        usernameNotice: raw.usernameNotice === "assigned" ? "assigned" as const : undefined,
    })),
    loader: ({ context: { queryClient }, params: { username } }) => queryClient.query(orpc.profile.getHeader.queryOptions({ input: { username } })),
    component: ProfileTop,
    head: ({ params: { username } }) => ({
        meta: [{ title: `${username} Profile - MyLists` }],
    }),
});


function ProfileTop() {
    const navigate = Route.useNavigate();
    const { username } = Route.useParams();
    const { usernameNotice } = Route.useSearch();
    const apiData = useSuspenseQuery(orpc.profile.getHeader.queryOptions({ input: { username } })).data;

    const onDismissNameNotice = () => {
        return navigate({ search: (prev) => ({ ...prev, usernameNotice: undefined }), replace: true });
    }

    return (
        <>
            <ProfileHeader
                social={apiData.social}
                profileUser={apiData.userData}
                onDismissUsernameNotice={onDismissNameNotice}
                showUsernameNotice={usernameNotice === "assigned"}
            />
            <Outlet/>
        </>
    );
}
