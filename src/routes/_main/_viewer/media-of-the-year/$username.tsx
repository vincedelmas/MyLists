import * as z from "zod";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {mediaOfYearYearSchema} from "@/lib/schemas/media-of-year.schema";
import {userMediaOfYearOptions} from "@/lib/client/react-query/query-options";
import {MediaOfYearTimeline} from "@/lib/client/components/media-of-year/MediaOfYearTimeline";


const mediaOfYearSearchSchema = z.object({
    editYear: mediaOfYearYearSchema.optional().catch(undefined),
});


export const Route = createFileRoute("/_main/_viewer/media-of-the-year/$username")({
    validateSearch: mediaOfYearSearchSchema,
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
