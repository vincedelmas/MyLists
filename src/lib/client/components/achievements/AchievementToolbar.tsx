import type {RefObject} from "react";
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
    ref?: RefObject<HTMLDivElement | null>;
    toolbar: AchievementsPageView["toolbar"];
}


export function AchievementToolbar({ ref, toolbar, isOwner }: AchievementToolbarProps) {
    const soundMuted = useAchievementSoundMuted();
    const statusOptions = toolbar.isPinnedTab
        ? STATUS_OPTIONS.filter((option) => option.id === "all" || option.id === "rare")
        : STATUS_OPTIONS;

    return (
        <div ref={ref} className="mt-4 flex flex-wrap items-center gap-3">
            <SearchInput
                value={toolbar.search}
                placeholder="Search..."
                aria-label="Search achievements"
                className="w-full sm:min-w-48 sm:flex-1"
                onChange={(ev) => toolbar.handleSearchChange(ev.target.value)}
            />

            <FilterSelect
                value={toolbar.sortMode}
                label="Sort achievements"
                options={toolbar.sortItems}
                className="w-full sm:w-52"
                onChange={toolbar.handleSortChange}
            />

            <ToggleGroup
                spacing={0}
                variant="outline"
                value={[toolbar.statusFilter]}
                onValueChange={(values) => {
                    const [next] = values as AchievementStatusFilter[];
                    if (next) toolbar.handleStatusChange(next);
                }}
            >
                {statusOptions.map((option) =>
                    <ToggleGroupItem key={option.id} value={option.id}>
                        {option.label}
                    </ToggleGroupItem>
                )}
            </ToggleGroup>

            {toolbar.canCompare &&
                <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5">
                    <Switch
                        checked={toolbar.compareMode}
                        id="compare-achievements"
                        onCheckedChange={toolbar.setCompareMode}
                    />
                    <Label htmlFor="compare-achievements" className="cursor-pointer whitespace-nowrap">
                        Compare
                    </Label>
                </div>
            }

            {toolbar.visibleHiddenLockedCount > 0 &&
                <Button variant="outline" onClick={toolbar.toggleRevealAllSecrets}>
                    {toolbar.revealAllSecrets ? <EyeOff/> : <Eye/>}
                    {toolbar.revealAllSecrets ? "Hide spoilers" : `Spoilers (${toolbar.visibleHiddenLockedCount})`}
                </Button>
            }

            {toolbar.showCollapseAll &&
                <Button
                    size="icon"
                    variant="outline"
                    onClick={toolbar.toggleAllGroupsCollapsed}
                    title={toolbar.allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                    aria-label={toolbar.allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                >
                    {toolbar.allGroupsCollapsed ? <ChevronsUpDown/> : <ChevronsDownUp/>}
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
