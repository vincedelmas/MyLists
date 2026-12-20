import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {simpleSearchSchema} from "@/lib/schemas/common.schema";
import {followsOptions} from "@/lib/client/react-query/query-options";
import {SocialConnectionsList} from "@/lib/client/components/user-profile/SocialConnectionsList";


export const Route = createFileRoute("/_main/_viewer/profile/$username/_header/follows")({
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search: { page } }) => ({ page }),
    context: ({ params: { username }, deps: { page } }) => ({
        followsQueryOptions: followsOptions(username, page),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.followsQueryOptions, staleTime: "static" });
    },
    component: ProfileFollows,
    head: () => ({ meta: [{ title: "Follows - MyLists" }] }),
});


function ProfileFollows() {
    const navigate = Route.useNavigate();
    const { username } = Route.useParams();
    const { followsQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(followsQueryOptions).data;

    return (
        <SocialConnectionsList
            kind="follows"
            profileOwner={username}
            users={apiData.users}
            pagination={apiData.pagination}
            onChangePage={page => void navigate({ search: prev => ({ ...prev, page }) })}
        />
    );
}
