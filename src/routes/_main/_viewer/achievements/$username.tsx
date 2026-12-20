import {useRef} from "react";
import {Award} from "lucide-react";
import {AchievementCategory} from "@/lib/utils/enums";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {activeTabSearch} from "@/lib/schemas/common.schema";
import type {AchPageData} from "@/lib/types/query.options.types";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {achievementOptions} from "@/lib/client/react-query/query-options";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/lib/types/profile-custom.types";
import {AchievementList} from "@/lib/client/components/achievements/AchievementList";
import {AchievementSummary} from "@/lib/client/components/achievements/AchievementSummary";
import {AchievementToolbar} from "@/lib/client/components/achievements/AchievementToolbar";
import {AchievementCategoryTabs} from "@/lib/client/components/achievements/AchievementCategoryTabs";
import {type AchievementCategoryFilter, useAchievementsPage} from "@/lib/client/components/achievements/use-achievements-page";


export const Route = createFileRoute("/_main/_viewer/achievements/$username")({
    validateSearch: activeTabSearch(["all", "pinned", ...Object.values(AchievementCategory)] as const, "all"),
    context: ({ params: { username } }) => ({
        achievementQueryOptions: achievementOptions(username),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.achievementQueryOptions, staleTime: Infinity });
    },
    component: AchievementPage,
    head: ({ params: { username } }) => ({
        meta: [{ title: `${username} Achievements - MyLists` }],
    }),
});


function AchievementPage() {
    const navigate = Route.useNavigate();
    const { username } = Route.useParams();
    const { activeTab } = Route.useSearch();
    const { achievementQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(achievementQueryOptions).data;

    return (
        <AchievementPageContent
            key={username}
            apiData={apiData}
            username={username}
            activeTab={activeTab}
            onNavigateCategory={(next) => {
                void navigate({
                    resetScroll: false,
                    search: { activeTab: next === "all" ? undefined : next },
                });
            }}
        />
    );
}


interface AchievementPageContentProps {
    username: string;
    apiData: AchPageData;
    activeTab: AchievementCategoryFilter;
    onNavigateCategory: (next: AchievementCategoryFilter) => void;
}


function AchievementPageContent({ username, apiData, activeTab, onNavigateCategory }: AchievementPageContentProps) {
    const toolbarRef = useRef<HTMLDivElement>(null);
    const view = useAchievementsPage({ apiData, activeTab, toolbarRef, onNavigateCategory });

    return (
        <div className="mb-12 flex flex-col pt-8">
            <PageHeader
                eyebrowIcon={Award}
                eyebrow="Trophy room"
                title={`${username}'s achievements`}
                asideValue={<QuickActions username={username}/>}
                description={apiData.isOwner
                    ? `Unlock trophies across media, minigames, and hidden secrets. Pin up to ${PROFILE_MAX_PINNED_ACHIEVEMENTS} 
                    to feature on your profile.`
                    : `Explore ${username}'s unlocked trophies, rarest badges, and category masteries.`
                }
            />
            <AchievementSummary
                summary={apiData.summary}
            />
            <AchievementToolbar
                ref={toolbarRef}
                toolbar={view.toolbar}
                isOwner={apiData.isOwner}
            />
            <AchievementCategoryTabs
                tabs={view.tabs}
                apiData={apiData}
            />
            <AchievementList
                list={view.list}
                apiData={apiData}
            />
            <Pagination
                {...view.pagination}
            />
        </div>
    );
}
