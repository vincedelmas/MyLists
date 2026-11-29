import type {RefObject} from "react";
import {Label} from "@/lib/client/components/ui/label";
import {Button} from "@/lib/client/components/ui/button";
import {Switch} from "@/lib/client/components/ui/switch";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {ChevronsDownUp, ChevronsUpDown, Eye, EyeOff, Volume2, VolumeX} from "lucide-react";
import {toggleAchievementSoundMuted, useAchievementSoundMuted} from "@/lib/client/achievements/achievement-toasts";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import type {AchievementSortMode, AchievementStatusFilter} from "@/lib/client/components/achievements/use-achievements-page";


const STATUS_OPTIONS: readonly { id: AchievementStatusFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "unlocked", label: "Unlocked" },
    { id: "locked", label: "Locked" },
    { id: "rare", label: "Rare" },
];


interface AchievementToolbarProps {
    search: string;
    isOwner: boolean;
    canCompare: boolean;
    compareMode: boolean;
    isPinnedTab: boolean;
    showCollapseAll: boolean;
    revealAllSecrets: boolean;
    allGroupsCollapsed: boolean;
    sortMode: AchievementSortMode;
    onToggleAllCollapsed: () => void;
    visibleHiddenLockedCount: number;
    onToggleRevealSecrets: () => void;
    statusFilter: AchievementStatusFilter;
    onSearchChange: (value: string) => void;
    onCompareChange: (checked: boolean) => void;
    toolbarRef: RefObject<HTMLDivElement | null>;
    onSortChange: (value: AchievementSortMode) => void;
    onStatusChange: (value: AchievementStatusFilter) => void;
    sortItems: Array<{ value: AchievementSortMode; label: string }>;
}


export function AchievementToolbar(props: AchievementToolbarProps) {
    const {
        toolbarRef, search, onSearchChange, sortMode, sortItems, onSortChange, statusFilter, onStatusChange,
        canCompare, compareMode, onCompareChange, visibleHiddenLockedCount, revealAllSecrets,
        onToggleRevealSecrets, showCollapseAll, allGroupsCollapsed, onToggleAllCollapsed, isOwner, isPinnedTab,
    } = props;

    const soundMuted = useAchievementSoundMuted();
    const statusOptions = isPinnedTab
        ? STATUS_OPTIONS.filter((option) => option.id === "all" || option.id === "rare")
        : STATUS_OPTIONS;

    return (
        <div ref={toolbarRef} className="mt-4 flex flex-wrap items-center gap-3">
            <SearchInput
                value={search}
                placeholder="Search..."
                aria-label="Search achievements"
                className="w-full sm:min-w-48 sm:flex-1"
                onChange={(ev) => onSearchChange(ev.target.value)}
            />

            <Select
                items={sortItems}
                value={sortMode}
                onValueChange={(value) => {
                    if (value) onSortChange(value as AchievementSortMode);
                }}
            >
                <SelectTrigger className="w-full sm:w-52">
                    <SelectValue/>
                </SelectTrigger>
                <SelectContent>
                    <SelectGroup>
                        {sortItems.map((item) =>
                            <SelectItem key={item.value} value={item.value}>
                                {item.label}
                            </SelectItem>
                        )}
                    </SelectGroup>
                </SelectContent>
            </Select>

            <ToggleGroup
                spacing={0}
                variant="outline"
                value={[statusFilter]}
                onValueChange={(values) => {
                    const [next] = values as AchievementStatusFilter[];
                    if (next) onStatusChange(next);
                }}
            >
                {statusOptions.map((option) =>
                    <ToggleGroupItem key={option.id} value={option.id}>
                        {option.label}
                    </ToggleGroupItem>
                )}
            </ToggleGroup>

            {canCompare &&
                <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5">
                    <Switch
                        checked={compareMode}
                        id="compare-achievements"
                        onCheckedChange={onCompareChange}
                    />
                    <Label htmlFor="compare-achievements" className="cursor-pointer whitespace-nowrap">
                        Compare
                    </Label>
                </div>
            }

            {visibleHiddenLockedCount > 0 &&
                <Button variant="outline" onClick={onToggleRevealSecrets}>
                    {revealAllSecrets ? <EyeOff/> : <Eye/>}
                    {revealAllSecrets ? "Hide spoilers" : `Spoilers (${visibleHiddenLockedCount})`}
                </Button>
            }

            {showCollapseAll &&
                <Button
                    size="icon"
                    variant="outline"
                    onClick={onToggleAllCollapsed}
                    aria-label={allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                    title={allGroupsCollapsed ? "Expand all categories" : "Collapse all categories"}
                >
                    {allGroupsCollapsed ? <ChevronsUpDown/> : <ChevronsDownUp/>}
                </Button>
            }

            {isOwner &&
                <Button
                    size="icon"
                    variant="outline"
                    onClick={() => toggleAchievementSoundMuted()}
                    aria-label={soundMuted ? "Unmute achievement unlock sound" : "Mute achievement unlock sound"}
                    title={soundMuted ? "Unlock sound muted — click to unmute" : "Mute achievement unlock sound"}
                >
                    {soundMuted ? <VolumeX/> : <Volume2/>}
                </Button>
            }
        </div>
    );
}
