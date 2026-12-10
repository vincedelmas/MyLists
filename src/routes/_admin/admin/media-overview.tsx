import {useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {MediaType} from "@/lib/utils/enums";
import {getThemeColor} from "@/lib/client/theme";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/lib/utils/formatting/number";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {ChartCard} from "@/lib/client/components/media-stats/ChartCard";
import {DataBarChart} from "@/lib/client/components/charts/DataBarChart";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {BadgePlus, BarChart3, LibraryBig, ListChecks, Users} from "lucide-react";
import {CompactStatsGrid} from "@/lib/client/components/media-stats/CompactStatsGrid";
import {adminMediaOverviewOptions} from "@/lib/client/react-query/query-options/admin.options";


export const Route = createFileRoute("/_admin/admin/media-overview")({
    context: () => ({
        mediaOverviewQueryOptions: adminMediaOverviewOptions,
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.mediaOverviewQueryOptions, staleTime: "static" });
    },
    component: MediaDashboardPage,
});


function MediaDashboardPage() {
    const { mediaOverviewQueryOptions } = Route.useRouteContext();
    const data = useSuspenseQuery(mediaOverviewQueryOptions).data;
    const [isolatedType, setIsolatedType] = useState<MediaType | null>(null);

    const { summary, previousMonthLabel } = data;
    const addedSeries = isolatedType ? data.monthlyAdded.filter(r => r.mediaType === isolatedType) : data.monthlyAdded;
    const updatesSeries = isolatedType ? data.monthlyUpdates.filter(r => r.mediaType === isolatedType) : data.monthlyUpdates;
    const seriesOrder = isolatedType ? [isolatedType] : [...ALL_MEDIA_TYPES];

    return (
        <>
            <PageHeader
                eyebrow="Administration"
                eyebrowIcon={LibraryBig}
                title="User media overview"
                asideLabel="Reporting window"
                asideValue="Last 12 months"
                description="Monthly list additions, updates, and users who added or updated media."
            />

            <section className="my-6 rounded-xl border p-5 shadow-xs sm:p-6" aria-label="Monthly media summary">
                <CompactStatsGrid
                    columns={4}
                    items={[
                        {
                            label: "Added this month",
                            icon: <BadgePlus className="size-4"/>,
                            value: formatNumber(summary.addedThisMonth),
                            note: `${formatNumber(summary.addedThisMonth - summary.addedLastMonth, { signDisplay: "exceptZero" })} vs ${previousMonthLabel} (${formatNumber(summary.addedLastMonth)})`,
                        },
                        {
                            label: "Updates this month",
                            icon: <ListChecks className="size-4"/>,
                            value: formatNumber(summary.updatesThisMonth),
                            note: `${formatNumber(summary.updatesThisMonth - summary.updatesLastMonth, { signDisplay: "exceptZero" })} vs ${previousMonthLabel} (${formatNumber(summary.updatesLastMonth)})`,
                        },
                        {
                            label: "Users adding or updating",
                            icon: <Users className="size-4"/>,
                            value: formatNumber(summary.activeMediaUsersThisMonth),
                            note: `${formatNumber(summary.activeMediaUsersThisMonth - summary.activeMediaUsersLastMonth, { signDisplay: "exceptZero" })} vs ${previousMonthLabel} (${formatNumber(summary.activeMediaUsersLastMonth)})`,
                        },
                        {
                            label: "Avg. updates / month",
                            note: "Across active months",
                            icon: <BarChart3 className="size-4"/>,
                            value: formatNumber(summary.avgMonthlyUpdates),
                        },
                    ]}
                />
            </section>

            <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter charts by media type">
                {ALL_MEDIA_TYPES.map(mediaType => {
                    const isSelected = isolatedType === mediaType;
                    return (
                        <button
                            key={mediaType}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => setIsolatedType(curr => curr === mediaType ? null : mediaType)}
                            className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs capitalize transition-opacity",
                                isSelected ? "border-foreground bg-muted font-medium text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
                                isolatedType && !isSelected && "opacity-40",
                            )}
                        >
                            <MainThemeIcon type={mediaType} size={13}/>
                            {mediaType}
                        </button>
                    );
                })}
            </div>

            <div className="grid min-w-0 gap-6 xl:grid-cols-2">
                <ChartCard
                    height={300}
                    title="Entries added / month"
                    emptyMessage="No list entries added in the last 12 months."
                    description="New items added to users’ lists each month."
                    hasData={addedSeries.some(row => row.count > 0)}
                >
                    <DataBarChart
                        x="month"
                        y="count"
                        z="mediaType"
                        height={300}
                        mode="stacked"
                        integerYTicks
                        hideZeroTooltipValues
                        data={addedSeries}
                        seriesOrder={seriesOrder}
                        tooltipSeriesFormatter={capitalize}
                        tooltipValueFormatter={formatNumber}
                        tooltipTotalFormatter={formatNumber}
                        fill={row => getThemeColor(row.mediaType)}
                        ariaLabel="List entries added per month by media type"
                        tooltipSeriesIcon={type => <MainThemeIcon type={type as MediaType} size={13}/>}
                    />
                </ChartCard>

                <ChartCard
                    height={300}
                    title="List updates / month"
                    emptyMessage="No media updates recorded in the last 12 months."
                    description="All list updates logged per month by media type."
                    hasData={updatesSeries.some(row => row.count > 0)}
                >
                    <DataBarChart
                        x="month"
                        y="count"
                        z="mediaType"
                        height={300}
                        mode="stacked"
                        integerYTicks
                        hideZeroTooltipValues
                        data={updatesSeries}
                        seriesOrder={seriesOrder}
                        tooltipSeriesFormatter={capitalize}
                        tooltipValueFormatter={formatNumber}
                        tooltipTotalFormatter={formatNumber}
                        fill={row => getThemeColor(row.mediaType)}
                        ariaLabel="List updates per month by media type"
                        tooltipSeriesIcon={type => <MainThemeIcon type={type as MediaType} size={13}/>}
                    />
                </ChartCard>
            </div>
        </>
    );
}
