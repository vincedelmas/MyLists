import {useAuth} from "@/lib/client/hooks/use-auth";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {searchValidator} from "@/lib/schemas/common.schema";
import {yearRecapInputSchema} from "@/lib/schemas/stats.schema";
import {userMediaOfYearOptions} from "@/lib/client/react-query/query-options";
import {MediaOfYearTimeline} from "@/lib/client/components/media-of-year/MediaOfYearTimeline";


export const Route = createFileRoute("/_main/_viewer/media-of-the-year/$username")({
    validateSearch: searchValidator((raw) => {
        const parsed = yearRecapInputSchema.shape.year.safeParse(raw.editYear);
        return { editYear: parsed.success ? parsed.data : undefined };
    }),
    context: ({ params: { username } }) => ({
        mediaOfYearQueryOptions: userMediaOfYearOptions(username),
    }),
    loader: ({ context }) => context.queryClient.query({ ...context.mediaOfYearQueryOptions, staleTime: "static" }),
    component: UserMediaOfYearPage,
    head: ({ params: { username } }) => ({
        meta: [{ title: `${username} Media of the Year - MyLists` }],
    }),
});


function UserMediaOfYearPage() {
    const { currentUser } = useAuth();
    const { editYear } = Route.useSearch();
    const { mediaOfYearQueryOptions } = Route.useRouteContext();
    const data = useSuspenseQuery(mediaOfYearQueryOptions).data;

    return (
        <MediaOfYearTimeline
            data={data}
            initialEditYear={editYear}
            isCurrent={currentUser?.id === data.user.id}
        />
    );
}
