import {cn} from "@/lib/utils/classnames";
import {AchievementCategory} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {Progress} from "@/lib/client/components/ui/progress";
import type {AchPageData} from "@/lib/types/query.options.types";
import {ACHIEVEMENT_CATEGORY_LABELS} from "@/lib/utils/achievements";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Award, ChevronDown, ChevronRight, Lock, Trophy} from "lucide-react";
import {AchievementCard} from "@/lib/client/components/achievements/AchievementCard";
import {AchievementCategoryIcon} from "@/lib/client/components/achievements/AchievementCategoryTabs";
import type {AchievementCategoryGroup, AchievementsPageView} from "@/lib/client/components/achievements/use-achievements-page";


interface AchievementListProps {
    apiData: AchPageData;
    view: AchievementsPageView;
}


export function AchievementList({ view, apiData }: AchievementListProps) {
    const { isOwner, pinnedCodeNames } = apiData;
    const query = view.search.trim();

    if (view.isEmpty) {
        return (
            <EmptyState
                icon={Award}
                className="mt-6 min-h-60 rounded-xl border"
                message={
                    view.currentCategory === "pinned" && !query && view.statusFilter === "all"
                        ? "You haven't pinned any achievements yet. Click the pin icon on an unlocked achievement to feature it on your profile."
                        : query ? `No achievements match "${view.search}".` : "No achievements in this view yet."
                }
            />
        );
    }

    if (view.shouldGroupByCategory) {
        return (
            <div className="mt-4 space-y-8">
                {view.groupedCategories.map((group, index) =>
                    <CategorySection
                        view={view}
                        group={group}
                        isOwner={isOwner}
                        key={group.category}
                        withTopDivider={group.category === AchievementCategory.SECRETS && index > 0}
                    />
                )}
            </div>
        );
    }

    const canReorderPins = view.currentCategory === "pinned"
        && view.effectiveSortMode === "default"
        && view.statusFilter === "all" && !query;

    return (
        <div className="mt-5">
            {view.flatMainItems.length > 0 &&
                <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
                    {view.flatMainItems.map((achievement) => {
                        const pinnedPos = pinnedCodeNames.indexOf(achievement.codeName);
                        const allowReorder = canReorderPins && pinnedPos >= 0;

                        return (
                            <AchievementCard
                                isOwner={isOwner}
                                key={achievement.id}
                                achievement={achievement}
                                compareMode={view.compareMode}
                                onTogglePin={view.handleTogglePin}
                                pinPending={view.pinMutationPending}
                                revealAllSecrets={view.revealAllSecrets}
                                canMovePrev={allowReorder && pinnedPos > 0}
                                isPinned={view.pinnedSet.has(achievement.codeName)}
                                highlighted={view.highlightedCode === achievement.codeName}
                                canMoveNext={allowReorder && pinnedPos < pinnedCodeNames.length - 1}
                                showCategory={view.currentCategory === "all" || view.currentCategory === "pinned"}
                                onMovePin={allowReorder ? (dir) => view.handleMovePin(achievement.codeName, dir) : undefined}
                            />
                        );
                    })}
                </div>
            }

            {view.flatHiddenItems.length > 0 && (
                <section aria-label="Hidden achievements" className={cn(view.flatMainItems.length > 0 && "mt-7")}>
                    <div className="mb-3 flex items-center gap-2 border-t pt-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        <Lock className="size-3.5 text-fuchsia-400"/>
                        {view.visibleHiddenLockedCount} hidden{" "}
                        {view.visibleHiddenLockedCount === 1 ? "achievement" : "achievements"} remaining
                    </div>
                    <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
                        {view.flatHiddenItems.map((achievement) =>
                            <AchievementCard
                                isPinned={false}
                                isOwner={isOwner}
                                key={achievement.id}
                                achievement={achievement}
                                compareMode={view.compareMode}
                                revealAllSecrets={view.revealAllSecrets}
                                showCategory={view.currentCategory === "all"}
                                highlighted={view.highlightedCode === achievement.codeName}
                            />
                        )}
                    </div>
                </section>
            )}
        </div>
    );
}


interface CategorySectionProps {
    isOwner: boolean;
    withTopDivider: boolean;
    view: AchievementsPageView;
    group: AchievementCategoryGroup;
}


function CategorySection({ group, isOwner, withTopDivider, view }: CategorySectionProps) {
    const label = ACHIEVEMENT_CATEGORY_LABELS[group.category];
    const isCollapsed = view.collapsedCategories.has(group.category);
    const isPerfected = group.totalCount > 0 && group.unlockedCount === group.totalCount;
    const pct = group.totalCount > 0 ? (group.unlockedCount / group.totalCount) * 100 : 0;

    return (
        <section aria-label={`${label} achievements`}>
            <Button
                size="bare"
                variant="ghost"
                aria-expanded={!isCollapsed}
                onClick={() => view.toggleCategoryCollapsed(group.category)}
                className={cn("group/cat-hdr mb-3.5 flex w-full flex-wrap items-center justify-between gap-3 py-1 text-left",
                    withTopDivider && "border-t pt-6")}
            >
                <div className="flex items-center gap-2.5">
                    {isCollapsed
                        ? <ChevronRight className="size-4 text-muted-foreground transition-colors group-hover/cat-hdr:text-foreground"/>
                        : <ChevronDown className="size-4 text-muted-foreground transition-colors group-hover/cat-hdr:text-foreground"/>
                    }
                    <AchievementCategoryIcon category={group.category}/>
                    <span className="text-sm font-semibold tracking-tight text-foreground transition-colors group-hover/cat-hdr:text-brand">
                        {label}
                    </span>
                    {isPerfected &&
                        <Badge variant="achievement" className="h-4.5 px-1.5 text-[10px] font-semibold">
                            <Trophy className="size-2.5!"/>
                            100%
                        </Badge>
                    }
                </div>
                <div className="flex items-center gap-2.5">
                    <Progress
                        value={pct}
                        className="w-24 max-sm:hidden"
                        aria-label={`${label} progress`}
                        color={isPerfected ? "var(--achievement)" : "var(--brand)"}
                    />
                    <span className={cn("text-xs font-medium tabular-nums", isPerfected ? "font-semibold text-achievement" : "text-muted-foreground")}>
                        {group.unlockedCount}/{group.totalCount}
                    </span>
                </div>
            </Button>

            {!isCollapsed &&
                <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
                    {group.items.map((achievement) =>
                        <AchievementCard
                            isOwner={isOwner}
                            key={achievement.id}
                            achievement={achievement}
                            compareMode={view.compareMode}
                            onTogglePin={view.handleTogglePin}
                            pinPending={view.pinMutationPending}
                            revealAllSecrets={view.revealAllSecrets}
                            isPinned={view.pinnedSet.has(achievement.codeName)}
                            highlighted={view.highlightedCode === achievement.codeName}
                        />
                    )}
                </div>
            }
        </section>
    );
}
