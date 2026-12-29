import {orpc} from "@/client/rpc/client";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {simpleSearchSchema} from "@/shared/schemas/common.schema";
import {SocialConnectionsList} from "@/client/components/user-profile/SocialConnectionsList";


export const Route = createFileRoute("/_main/_viewer/profile/$username/_header/followers")({
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search: { page } }) => ({ page }),
    loader: ({ context: { queryClient }, params: { username }, deps: { page } }) => {
        return queryClient.query({ ...orpc.profile.getFollowers.queryOptions({ input: { username, page: page ?? 1 } }), staleTime: "static" });
    },
    component: ProfileFollowers,
    head: () => ({ meta: [{ title: "Followers - MyLists" }] }),
});


function ProfileFollowers() {
    const navigate = Route.useNavigate();
    const { username } = Route.useParams();
    const { page } = Route.useSearch();
    const apiData = useSuspenseQuery(orpc.profile.getFollowers.queryOptions({ input: { username, page: page ?? 1 } })).data;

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
