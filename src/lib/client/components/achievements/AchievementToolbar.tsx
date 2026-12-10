import {Label} from "@/lib/client/components/ui/label";
import {Button} from "@/lib/client/components/ui/button";
import {Switch} from "@/lib/client/components/ui/switch";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {FilterSelect} from "@/lib/client/components/general/FilterSelect";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {ChevronsDownUp, ChevronsUpDown, Eye, EyeOff, Volume2, VolumeX} from "lucide-react";
import {toggleAchievementSoundMuted, useAchievementSoundMuted} from "@/lib/client/achievements/achievement-toasts";
import type {AchievementStatusFilter, AchievementsPageView} from "@/lib/client/components/achievements/use-achievements-page";


const STATUS_OPTIONS: readonly { id: AchievementStatusFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "unlocked", label: "Unlocked" },
    { id: "locked", label: "Locked" },
    { id: "rare", label: "Rare" },
];


interface AchievementToolbarProps {
    isOwner: boolean;
    view: AchievementsPageView;
}


export function AchievementToolbar({ view, isOwner }: AchievementToolbarProps) {
    const soundMuted = useAchievementSoundMuted();
    const isPinnedTab = view.currentCategory === "pinned";
    const showCollapseAll = view.groupedCategories.length > 1;

    const statusOptions = isPinnedTab
        ? STATUS_OPTIONS.filter((option) => option.id === "all" || option.id === "rare")
        : STATUS_OPTIONS;

    return (
        <div ref={view.toolbarRef} className="mt-4 flex flex-wrap items-center gap-3">
            <SearchInput
                value={view.search}
                placeholder="Search..."
                aria-label="Search achievements"
                className="w-full sm:min-w-48 sm:flex-1"
                onChange={(ev) => view.handleSearchChange(ev.target.value)}
            />

            <FilterSelect
                options={view.sortItems}
                label="Sort achievements"
                className="w-full sm:w-52"
                value={view.effectiveSortMode}
                onChange={view.handleSortChange}
            />

            <ToggleGroup
                spacing={0}
                variant="outline"
                value={[view.statusFilter]}
                onValueChange={(values) => {
                    const [next] = values as AchievementStatusFilter[];
                    if (next) view.handleStatusChange(next);
                }}
            >
                {statusOptions.map((option) =>
                    <ToggleGroupItem key={option.id} value={option.id}>
                        {option.label}
                    </ToggleGroupItem>
                )}
            </ToggleGroup>

            {view.canCompare &&
                <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5">
                    <Switch
                        checked={view.compareMode}
                        id="compare-achievements"
                        onCheckedChange={view.setCompareMode}
                    />
                    <Label htmlFor="compare-achievements" className="cursor-pointer whitespace-nowrap">
                        Compare
                    </Label>
                </div>
            }

            {view.visibleHiddenLockedCount > 0 &&
                <Button variant="outline" onClick={view.toggleRevealAllSecrets}>
                    {view.revealAllSecrets ? <EyeOff/> : <Eye/>}
                    {view.revealAllSecrets ? "Hide spoilers" : `Spoilers (${view.visibleHiddenLockedCount})`}
                </Button>
            }

            {showCollapseAll &&
                <Button
                    size="icon"
                    variant="outline"
                    onClick={view.toggleAllGroupsCollapsed}
                    title={view.allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                    aria-label={view.allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                >
                    {view.allGroupsCollapsed ? <ChevronsUpDown/> : <ChevronsDownUp/>}
                </Button>
            }

            {isOwner &&
                <Button
                    size="icon"
                    variant="outline"
                    onClick={() => toggleAchievementSoundMuted()}
                    title={soundMuted ? "Unlock sound muted — click to unmute" : "Mute achievement unlock sound"}
                    aria-label={soundMuted ? "Unmute achievement unlock sound" : "Mute achievement unlock sound"}
                >
                    {soundMuted ? <VolumeX/> : <Volume2/>}
                </Button>
            }
        </div>
    );
}
