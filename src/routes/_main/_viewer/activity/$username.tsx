import {createFileRoute} from "@tanstack/react-router";
import {formatMonth} from "@/lib/utils/formatting/date";
import {validateMonthlyActivitySearch} from "@/lib/schemas/activity.schema";
import {MonthlyActivityContent} from "@/lib/client/components/activity/MonthlyActivityContent";
import {monthlyActivityOptions, monthlyActivityStatsOptions} from "@/lib/client/react-query/query-options";


export const Route = createFileRoute("/_main/_viewer/activity/$username")({
    validateSearch: validateMonthlyActivitySearch,
    loaderDeps: ({ search: { display: _display, ...filters } }) => ({ filters }),
    context: ({ params: { username }, deps: { filters } }) => ({
        activityQueryOptions: monthlyActivityOptions(username, filters),
        activityStatsQueryOptions: monthlyActivityStatsOptions(username, { year: filters.year, month: filters.month, view: filters.view }),
    }),
    loader: async ({ context }) => {
        await Promise.all([
            context.queryClient.query({ ...context.activityQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.activityStatsQueryOptions, staleTime: "static" }),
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
    const { activityQueryOptions, activityStatsQueryOptions } = Route.useRouteContext();

    return (
        <MonthlyActivityContent
            filters={filters}
            username={username}
            activityQueryOptions={activityQueryOptions}
            activityStatsQueryOptions={activityStatsQueryOptions}
        />
    );
}
