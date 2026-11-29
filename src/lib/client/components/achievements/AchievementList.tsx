import {cn} from "@/lib/utils/classnames";
import {AchievementCategory} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {AchCard} from "@/lib/types/query.options.types";
import {Button} from "@/lib/client/components/ui/button";
import {Progress} from "@/lib/client/components/ui/progress";
import {ACHIEVEMENT_CATEGORY_LABELS} from "@/lib/utils/achievements";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Award, ChevronDown, ChevronRight, Lock, Trophy} from "lucide-react";
import {AchievementCard} from "@/lib/client/components/achievements/AchievementCard";
import {AchievementCategoryIcon} from "@/lib/client/components/achievements/AchievementCategoryTabs";
import {AchievementCategoryFilter, AchievementCategoryGroup, AchievementSortMode, AchievementStatusFilter} from "@/lib/client/components/achievements/use-achievements-page";


interface AchievementListProps {
    search: string;
    isEmpty: boolean;
    isOwner: boolean;
    pinPending: boolean;
    compareMode: boolean;
    pinnedSet: Set<string>;
    flatMainItems: AchCard[];
    revealAllSecrets: boolean;
    pinnedCodeNames: string[];
    flatHiddenItems: AchCard[];
    highlightedCode: string | null;
    shouldGroupByCategory: boolean;
    visibleHiddenLockedCount: number;
    statusFilter: AchievementStatusFilter;
    effectiveSortMode: AchievementSortMode;
    onTogglePin: (codeName: string) => void;
    currentCategory: AchievementCategoryFilter;
    groupedCategories: AchievementCategoryGroup[];
    collapsedCategories: Set<AchievementCategory>;
    onMovePin: (codeName: string, direction: "prev" | "next") => void;
    onToggleCategoryCollapsed: (category: AchievementCategory) => void;
}


export function AchievementList(props: AchievementListProps) {
    const {
        isEmpty, isOwner, search, compareMode, pinPending, revealAllSecrets, highlightedCode, pinnedCodeNames,
        pinnedSet, statusFilter, currentCategory, effectiveSortMode, shouldGroupByCategory, groupedCategories,
        collapsedCategories, flatMainItems, flatHiddenItems, visibleHiddenLockedCount, onToggleCategoryCollapsed, onTogglePin, onMovePin,
    } = props;

    const query = search.trim();

    if (isEmpty) {
        return (
            <EmptyState
                icon={Award}
                className="mt-6 min-h-60 rounded-xl border"
                message={
                    currentCategory === "pinned" && !query && statusFilter === "all"
                        ? "You haven't pinned any achievements yet. Click the pin icon on an unlocked achievement to feature it on your profile."
                        : query ? `No achievements match "${search}".` : "No achievements in this view yet."
                }
            />
        );
    }

    if (shouldGroupByCategory) {
        return (
            <div className="mt-4 space-y-8">
                {groupedCategories.map((group, index) =>
                    <CategorySection
                        group={group}
                        isOwner={isOwner}
                        key={group.category}
                        pinnedSet={pinnedSet}
                        pinPending={pinPending}
                        compareMode={compareMode}
                        onTogglePin={onTogglePin}
                        highlightedCode={highlightedCode}
                        revealAllSecrets={revealAllSecrets}
                        isCollapsed={collapsedCategories.has(group.category)}
                        onToggleCollapsed={() => onToggleCategoryCollapsed(group.category)}
                        withTopDivider={group.category === AchievementCategory.SECRETS && index > 0}
                    />
                )}
            </div>
        );
    }

    const canReorderPins = currentCategory === "pinned"
        && effectiveSortMode === "default"
        && statusFilter === "all" && !query;

    return (
        <div className="mt-5">
            {flatMainItems.length > 0 &&
                <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
                    {flatMainItems.map((achievement) => {
                        const pinnedPos = pinnedCodeNames.indexOf(achievement.codeName);
                        const allowReorder = canReorderPins && pinnedPos >= 0;

                        return (
                            <AchievementCard
                                isOwner={isOwner}
                                key={achievement.id}
                                pinPending={pinPending}
                                achievement={achievement}
                                compareMode={compareMode}
                                onTogglePin={onTogglePin}
                                revealAllSecrets={revealAllSecrets}
                                canMovePrev={allowReorder && pinnedPos > 0}
                                isPinned={pinnedSet.has(achievement.codeName)}
                                highlighted={highlightedCode === achievement.codeName}
                                canMoveNext={allowReorder && pinnedPos < pinnedCodeNames.length - 1}
                                showCategory={currentCategory === "all" || currentCategory === "pinned"}
                                onMovePin={allowReorder ? (dir) => onMovePin(achievement.codeName, dir) : undefined}
                            />
                        );
                    })}
                </div>
            }

            {flatHiddenItems.length > 0 && (
                <section aria-label="Hidden achievements" className={cn(flatMainItems.length > 0 && "mt-7")}>
                    <div className="mb-3 flex items-center gap-2 border-t pt-5 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        <Lock className="size-3.5 text-fuchsia-400"/>
                        {visibleHiddenLockedCount} hidden{" "}
                        {visibleHiddenLockedCount === 1 ? "achievement" : "achievements"} remaining
                    </div>
                    <div className="grid grid-cols-2 gap-3.5 max-md:grid-cols-1">
                        {flatHiddenItems.map((achievement) =>
                            <AchievementCard
                                isPinned={false}
                                isOwner={isOwner}
                                key={achievement.id}
                                achievement={achievement}
                                compareMode={compareMode}
                                revealAllSecrets={revealAllSecrets}
                                showCategory={currentCategory === "all"}
                                highlighted={highlightedCode === achievement.codeName}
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
    pinPending: boolean;
    compareMode: boolean;
    isCollapsed: boolean;
    pinnedSet: Set<string>;
    withTopDivider: boolean;
    revealAllSecrets: boolean;
    onToggleCollapsed: () => void;
    highlightedCode: string | null;
    group: AchievementCategoryGroup;
    onTogglePin: (codeName: string) => void;
}


function CategorySection(props: CategorySectionProps) {
    const {
        group, isOwner, compareMode, pinPending, revealAllSecrets, highlightedCode,
        pinnedSet, isCollapsed, withTopDivider, onToggleCollapsed, onTogglePin,
    } = props;

    const label = ACHIEVEMENT_CATEGORY_LABELS[group.category];
    const isPerfected = group.totalCount > 0 && group.unlockedCount === group.totalCount;
    const pct = group.totalCount > 0 ? (group.unlockedCount / group.totalCount) * 100 : 0;

    return (
        <section aria-label={`${label} achievements`}>
            <Button
                size="bare"
                variant="ghost"
                onClick={onToggleCollapsed}
                aria-expanded={!isCollapsed}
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
                            pinPending={pinPending}
                            achievement={achievement}
                            compareMode={compareMode}
                            onTogglePin={onTogglePin}
                            revealAllSecrets={revealAllSecrets}
                            isPinned={pinnedSet.has(achievement.codeName)}
                            highlighted={highlightedCode === achievement.codeName}
                        />
                    )}
                </div>
            }
        </section>
    );
}
