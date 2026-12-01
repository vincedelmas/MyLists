import {formatDate} from "@/lib/utils/formatting/date";
import {AlertTriangle, BarChart3, Calendar, Clock, Radio} from "lucide-react";
import {formatMs, formatNumber, formatPercent} from "@/lib/utils/formatting/number";
import {CompactStatsGrid} from "@/lib/client/components/media-stats/CompactStatsGrid";
import type {AdminApiRequestsData} from "@/lib/client/react-query/query-options/admin.options";


export function ApiRequestOverview({ summary }: { summary: AdminApiRequestsData["summary"] }) {
    const errorRate = summary.total ? summary.failed / summary.total * 100 : 0;

    return (
        <section className="my-6 rounded-xl border p-5 shadow-xs sm:p-6" aria-label="All-time API request statistics">
            <CompactStatsGrid
                columns={5}
                items={[
                    {
                        note: "All time",
                        label: "Total requests",
                        icon: <Radio className="size-4"/>,
                        value: formatNumber(summary.total),
                    },
                    {
                        label: "Avg. per day",
                        note: "Since monitoring began",
                        icon: <BarChart3 className="size-4"/>,
                        value: formatNumber(summary.avgPerDay, { maximumFractionDigits: 1 }),
                    },
                    {
                        label: "Failed requests",
                        value: formatNumber(summary.failed),
                        icon: <AlertTriangle className="size-4"/>,
                        note: `${formatPercent(errorRate)} failure rate`,
                    },
                    {
                        label: "Avg. latency",
                        note: "Across all providers",
                        icon: <Clock className="size-4"/>,
                        value: formatMs(summary.avgDurationMs),
                    },
                    {
                        label: "Busiest day",
                        note: formatDate(summary.busiestDay),
                        icon: <Calendar className="size-4"/>,
                        value: formatNumber(summary.busiestDayCount),
                    },
                ]}
            />
        </section>
    );
}
