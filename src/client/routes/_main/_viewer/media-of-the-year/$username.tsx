import {orpc} from "@/client/rpc/client";
import {useAuth} from "@/client/hooks/use-auth";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {searchValidator} from "@/shared/schemas/common.schema";
import {yearRecapInputSchema} from "@/shared/schemas/stats.schema";
import {MediaOfYearTimeline} from "@/client/components/media-of-year/MediaOfYearTimeline";


export const Route = createFileRoute("/_main/_viewer/media-of-the-year/$username")({
    validateSearch: searchValidator((raw) => {
        const parsed = yearRecapInputSchema.shape.year.safeParse(raw.editYear);
        return { editYear: parsed.success ? parsed.data : undefined };
    }),
    loader: ({ context: { queryClient }, params: { username } }) => {
        return queryClient.query({ ...orpc.stats.getMediaOfYear.queryOptions({ input: { username } }), staleTime: "static" });
    },
    component: UserMediaOfYearPage,
    head: ({ params: { username } }) => ({
        meta: [{ title: `${username} Media of the Year - MyLists` }],
    }),
});


function UserMediaOfYearPage() {
    const { currentUser } = useAuth();
    const { editYear } = Route.useSearch();
    const { username } = Route.useParams();
    const data = useSuspenseQuery(orpc.stats.getMediaOfYear.queryOptions({ input: { username } })).data;

    return (
        <MediaOfYearTimeline
            data={data}
            initialEditYear={editYear}
            isCurrent={currentUser?.id === data.user.id}
        />
    );
}
