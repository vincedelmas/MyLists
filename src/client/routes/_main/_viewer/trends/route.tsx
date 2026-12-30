import {MediaType} from "@/shared/utils/enums";
import {Flame, TrendingUp} from "lucide-react";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/shared/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {compareDateInputs} from "@/shared/utils/formatting/date";
import {TrendGrid} from "@/client/components/trends/TrendGrid";
import {TrendHero} from "@/client/components/trends/TrendHero";
import {orpc} from "@/client/rpc/client";
import {TabNav} from "@/client/components/general/TabNav";
import {PageHeader} from "@/client/components/general/PageHeader";
import {activeTabSearch} from "@/shared/schemas/common.schema";
import {TREND_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import {createMediaTabItems} from "@/client/components/general/media-type-options";


export const Route = createFileRoute("/_main/_viewer/trends")({
    validateSearch: activeTabSearch(["all", ...TREND_MEDIA_TYPES] as const, "all"),
    loader: ({ context: { queryClient } }) => {
        return queryClient.query({ ...orpc.media.getTrends.queryOptions(), staleTime: "static" });
    },
    component: TrendsPage,
    head: () => ({ meta: [{ title: "Weekly trends - MyLists" }] }),
});


function TrendsPage() {
    const { activeTab } = Route.useSearch();
    const mediaTabs = createMediaTabItems(TREND_MEDIA_TYPES, { leading: "all" });
    const trendsByType = useSuspenseQuery(orpc.media.getTrends.queryOptions()).data;

    const allTrends = TREND_MEDIA_TYPES
        .flatMap((mediaType) => trendsByType[mediaType])
        .sort((a, b) => compareDateInputs(b.releaseDate, a.releaseDate));

    const filteredTrends = activeTab === "all" ? allTrends : trendsByType[activeTab];
    const heroMedia = trendsByType[activeTab === "all" ? MediaType.MOVIES : activeTab][0];

    return (
        <div className="mb-8 flex flex-col pt-8">
            <PageHeader
                eyebrowIcon={Flame}
                title="Weekly trends"
                asideIcon={TrendingUp}
                eyebrow="Popular this week"
                asideLabel="On this page"
                description="The movies, series and games drawing the most attention this week."
                asideValue={<>{formatNumber(filteredTrends.length)} {filteredTrends.length === 1 ? "title" : "titles"}</>}
                navigation={
                    <TabNav
                        tabs={mediaTabs}
                        value={activeTab}
                        triggerClassName="max-sm:px-3"
                        renderTrigger={(tab, props) =>
                            <Link
                                {...props}
                                to="/trends"
                                resetScroll={false}
                                search={{ activeTab: tab.id === "all" ? undefined : tab.id }}
                            />
                        }
                    />
                }
            />

            <div>
                <TrendHero
                    trend={heroMedia}
                />

                <TrendGrid
                    data={filteredTrends}
                />
            </div>
        </div>
    );
}
