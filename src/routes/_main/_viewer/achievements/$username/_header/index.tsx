import {Award} from "lucide-react";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {achievementTabSearchSchema} from "@/lib/schemas";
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


export const Route = createFileRoute("/_main/_viewer/achievements/$username/_header/")({
    validateSearch: achievementTabSearchSchema,
    context: ({ params: { username } }) => ({
        achievementQueryOptions: achievementOptions(username),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.achievementQueryOptions, staleTime: "static" });
    },
    component: AchievementPage,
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
    const view = useAchievementsPage({ username, apiData, activeTab, onNavigateCategory });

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

            <AchievementSummary summary={apiData.summary}/>

            <AchievementToolbar
                search={view.search}
                isOwner={apiData.isOwner}
                sortItems={view.sortItems}
                toolbarRef={view.toolbarRef}
                canCompare={view.canCompare}
                compareMode={view.compareMode}
                statusFilter={view.statusFilter}
                sortMode={view.effectiveSortMode}
                onSortChange={view.handleSortChange}
                onCompareChange={view.setCompareMode}
                onSearchChange={view.handleSearchChange}
                onStatusChange={view.handleStatusChange}
                revealAllSecrets={view.revealAllSecrets}
                allGroupsCollapsed={view.allGroupsCollapsed}
                isPinnedTab={view.currentCategory === "pinned"}
                showCollapseAll={view.groupedCategories.length > 1}
                onToggleRevealSecrets={view.toggleRevealAllSecrets}
                onToggleAllCollapsed={view.toggleAllGroupsCollapsed}
                visibleHiddenLockedCount={view.visibleHiddenLockedCount}
            />

            <AchievementCategoryTabs
                isOwner={apiData.isOwner}
                categoryStats={view.categoryStats}
                perfectCategories={view.perfectSet}
                currentCategory={view.currentCategory}
                pinnedCount={apiData.pinnedCodeNames.length}
                onCategoryChange={view.handleCategoryChange}
                totalUnlocked={apiData.summary.totalUnlocked}
                availableCategories={view.availableCategories}
                totalAvailable={apiData.summary.totalAvailable}
            />

            <AchievementList
                search={view.search}
                isEmpty={view.isEmpty}
                isOwner={apiData.isOwner}
                pinnedSet={view.pinnedSet}
                onMovePin={view.handleMovePin}
                compareMode={view.compareMode}
                statusFilter={view.statusFilter}
                onTogglePin={view.handleTogglePin}
                flatMainItems={view.flatMainItems}
                pinPending={view.pinMutationPending}
                flatHiddenItems={view.flatHiddenItems}
                currentCategory={view.currentCategory}
                highlightedCode={view.highlightedCode}
                revealAllSecrets={view.revealAllSecrets}
                pinnedCodeNames={apiData.pinnedCodeNames}
                effectiveSortMode={view.effectiveSortMode}
                groupedCategories={view.groupedCategories}
                collapsedCategories={view.collapsedCategories}
                shouldGroupByCategory={view.shouldGroupByCategory}
                visibleHiddenLockedCount={view.visibleHiddenLockedCount}
                onToggleCategoryCollapsed={view.toggleCategoryCollapsed}
            />

            <Pagination
                currentPage={view.safePage}
                totalPages={view.totalPages}
                onChangePage={view.handlePageChange}
            />
        </div>
    );
}
