import {formatDate} from "@/shared/utils/formatting/date";
import {capitalize} from "@/shared/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {adminStatsRangeSchema, type AdminStatsRange} from "@/shared/schemas/admin.schema";
import {BarChart3, Flame, RefreshCw, Users} from "lucide-react";
import {PageHeader} from "@/client/components/general/PageHeader";
import {orpc} from "@/client/rpc/client";
import {CompactStatsGrid} from "@/client/components/media-stats/CompactStatsGrid";
import {MediaRefreshUsers} from "@/client/components/admin/media-refresh/MediaRefreshUsers";
import {MediaRefreshCharts} from "@/client/components/admin/media-refresh/MediaRefreshCharts";
import {MediaRefreshHistory} from "@/client/components/admin/media-refresh/MediaRefreshHistory";


export const Route = createFileRoute("/_admin/admin/media-refresh")({
    validateSearch: adminStatsRangeSchema,
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context: { queryClient }, deps: { search } }) => {
        return queryClient.query({ ...orpc.admin.getMediaRefreshStats.queryOptions({ input: search }), staleTime: "static" });
    },
    component: MediaRefreshPage,
});


function MediaRefreshPage() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const data = useSuspenseQuery(orpc.admin.getMediaRefreshStats.queryOptions({ input: search })).data;

    const updateFilters = (params: AdminStatsRange) => {
        void navigate({ search: prev => ({ ...prev, ...params }), resetScroll: false });
    };

    return (
        <>
            <PageHeader
                eyebrowIcon={RefreshCw}
                eyebrow="Administration"
                title="Metadata refreshes"
                description="Monitor metadata refresh activity across the catalog and the accounts contributing to it."
            />
            <section className="my-6 rounded-xl border p-5 shadow-xs sm:p-6" aria-label="All-time refresh statistics">
                <CompactStatsGrid columns={4} items={[
                    {
                        label: "Total refreshes",
                        icon: <RefreshCw className="size-4"/>,
                        value: formatNumber(data.summary.total),
                    },
                    {
                        label: "Contributing accounts",
                        icon: <Users className="size-4"/>,
                        value: formatNumber(data.summary.uniqueUsers),
                    },
                    {
                        label: "Avg. per day",
                        icon: <BarChart3 className="size-4"/>,
                        value: formatNumber(data.summary.avgPerDay),
                    },
                    {
                        icon: <Flame className="size-4"/>,
                        value: formatDate(data.summary.busiestDay),
                        label: `Busiest day: ${formatNumber(data.summary.busiestCount)} refreshes`,
                    },
                    ...data.totalsByRole.map(row => ({
                        value: formatNumber(row.count),
                        icon: <Users className="size-4"/>,
                        label: `Contrib. ${capitalize(row.role)}`,
                        note: `${formatNumber(row.userCount)} ${row.userCount === 1 ? "account" : "accounts"}`,
                    }))
                ]}/>
            </section>
            <MediaRefreshCharts
                data={data}
                onRangeChange={dailyRange => updateFilters({ dailyRange })}
            />
            <MediaRefreshUsers
                data={data}
                onRangeChange={topRange => updateFilters({ topRange })}
            />
            <MediaRefreshHistory
                history={data.recentRefreshes}
                onPageChange={recentPage => updateFilters({ recentPage })}
            />
        </>
    );
}
