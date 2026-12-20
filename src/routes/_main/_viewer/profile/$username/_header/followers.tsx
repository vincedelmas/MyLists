import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {simpleSearchSchema} from "@/lib/schemas/common.schema";
import {followersOptions} from "@/lib/client/react-query/query-options";
import {SocialConnectionsList} from "@/lib/client/components/user-profile/SocialConnectionsList";


export const Route = createFileRoute("/_main/_viewer/profile/$username/_header/followers")({
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search: { page } }) => ({ page }),
    context: ({ params: { username }, deps: { page } }) => ({
        followersQueryOptions: followersOptions(username, page),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.followersQueryOptions, staleTime: "static" });
    },
    component: ProfileFollowers,
    head: () => ({ meta: [{ title: "Followers - MyLists" }] }),
});


function ProfileFollowers() {
    const navigate = Route.useNavigate();
    const { username } = Route.useParams();
    const { followersQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(followersQueryOptions).data;

    return (
        <SocialConnectionsList
            kind="followers"
            profileOwner={username}
            users={apiData.users}
            pagination={apiData.pagination}
            onChangePage={page => void navigate({ search: prev => ({ ...prev, page }) })}
        />
    );
}
