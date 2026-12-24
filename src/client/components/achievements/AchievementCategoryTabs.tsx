import {cn} from "@/client/utils/classnames";
import {AchievementCategory} from "@/shared/utils/enums";
import {formatNumber} from "@/shared/utils/formatting/number";
import type {AchPageData} from "@/client/react-query/query.options.types";
import {MainThemeIcon} from "@/client/components/general/MainIcons";
import {PROFILE_MAX_PINNED_ACHIEVEMENTS} from "@/shared/types/profile-custom.types";
import {Check, Compass, Gamepad2, LayoutGrid, Lock, Pin, Users} from "lucide-react";
import {ToggleGroup, ToggleGroupItem} from "@/client/components/ui/toggle-group";
import {ACHIEVEMENT_CATEGORY_LABELS, isMediaAchievementCategory} from "@/shared/utils/achievements";
import type {AchievementCategoryFilter, AchievementsPageView} from "@/client/components/achievements/use-achievements-page";


export const AchievementCategoryIcon = ({ category }: { category: AchievementCategoryFilter }) => {
    if (category === "all") return <LayoutGrid className="size-3.5 text-muted-foreground"/>;
    if (category === "pinned") return <Pin className="size-3.5 text-brand"/>;
    if (isMediaAchievementCategory(category)) return <MainThemeIcon type={category} size={15}/>;
    if (category === AchievementCategory.GENERAL) return <Compass className="size-3.5 text-brand"/>;
    if (category === AchievementCategory.MINIGAMES) return <Gamepad2 className="size-3.5 text-series"/>;
    if (category === AchievementCategory.COMMUNITY) return <Users className="size-3.5 text-info"/>;

    return <Lock className="size-3.5 text-fuchsia-400"/>;
};


interface AchievementCategoryTabsProps {
    apiData: AchPageData;
    tabs: AchievementsPageView["tabs"];
}


export function AchievementCategoryTabs({ tabs, apiData }: AchievementCategoryTabsProps) {
    const { totalUnlocked, totalAvailable } = apiData.summary;
    const isAllComplete = totalAvailable > 0 && totalUnlocked === totalAvailable;

    return (
        <nav className="mt-5 border-b pb-5">
            <ToggleGroup
                spacing={2}
                variant="outline"
                className="flex-wrap"
                value={[tabs.currentCategory]}
                onValueChange={(values) => {
                    const [next] = values as AchievementCategoryFilter[];
                    if (next) tabs.handleCategoryChange(next);
                }}
            >
                <ToggleGroupItem value="all" className="gap-2 text-muted-foreground">
                    <AchievementCategoryIcon category="all"/>
                    <span>All</span>
                    <span className={cn("inline-flex items-center gap-1 tabular-nums",
                        isAllComplete ? "font-semibold text-achievement" : "text-muted-foreground")}
                    >
                        {isAllComplete && <Check className="size-3"/>}
                        {formatNumber(totalUnlocked)}/{formatNumber(totalAvailable)}
                    </span>
                </ToggleGroupItem>

                {tabs.availableCategories.map((category) => {
                    const isPerfect = tabs.perfectSet.has(category);
                    const stats = tabs.categoryStats.get(category) ?? { unlocked: 0, total: 0 };

                    return (
                        <ToggleGroupItem key={category} value={category} className="gap-2 text-muted-foreground">
                            <AchievementCategoryIcon category={category}/>
                            <span>{ACHIEVEMENT_CATEGORY_LABELS[category]}</span>
                            <span className={cn("inline-flex items-center gap-1 tabular-nums",
                                isPerfect ? "font-semibold text-achievement" : "text-muted-foreground")}
                            >
                                {isPerfect && <Check className="size-3"/>}
                                {stats.unlocked}/{stats.total}
                            </span>
                        </ToggleGroupItem>
                    );
                })}

                {apiData.isOwner &&
                    <ToggleGroupItem value="pinned" className="gap-2 text-muted-foreground">
                        <AchievementCategoryIcon category="pinned"/>
                        <span>Pinned</span>
                        <span className="tabular-nums text-muted-foreground">
                            {apiData.pinnedCodeNames.length}/{PROFILE_MAX_PINNED_ACHIEVEMENTS}
                        </span>
                    </ToggleGroupItem>
                }
            </ToggleGroup>
        </nav>
    );
}
