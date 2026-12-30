import {orpc} from "@/client/rpc/client";
import {createFileRoute} from "@tanstack/react-router";
import {formatMonth} from "@/shared/utils/formatting/date";
import {validateMonthlyActivitySearch} from "@/shared/schemas/activity.schema";
import {MonthlyActivityContent} from "@/client/components/activity/MonthlyActivityContent";


export const Route = createFileRoute("/_main/_viewer/activity/$username")({
    validateSearch: validateMonthlyActivitySearch,
    loaderDeps: ({ search: { display: _display, ...filters } }) => ({ filters }),
    loader: async ({ context: { queryClient }, params: { username }, deps: { filters } }) => {
        await Promise.all([
            queryClient.query({ ...orpc.activity.get.queryOptions({ input: { username, ...filters } }), staleTime: "static" }),
            queryClient.query({
                ...orpc.activity.getStats.queryOptions({ input: { username, year: filters.year, month: filters.month, view: filters.view } }),
                staleTime: "static",
            }),
        ]);
    },
    component: MonthlyActivityPage,
    head: ({ params: { username }, match: { search } }) => {
        const period = search.view === "year" ? search.year : `${formatMonth(search.month)} ${search.year}`;
        return { meta: [{ title: `${period} activity for ${username} - MyLists` }] };
    },
});


function MonthlyActivityPage() {
    const filters = Route.useSearch();
    const { username } = Route.useParams();

    return (
        <MonthlyActivityContent
            filters={filters}
            username={username}
        />
    );
}
