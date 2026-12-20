import {useId, useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {MediaType} from "@/lib/utils/enums";
import {useQuery} from "@tanstack/react-query";
import {toItemKey} from "@/lib/utils/media/item-key";
import {toast} from "@/lib/client/components/ui/toast";
import {Input} from "@/lib/client/components/ui/input";
import {extractYear} from "@/lib/utils/formatting/date";
import {Button} from "@/lib/client/components/ui/button";
import {DialogRootChangeEventDetails} from "@base-ui/react";
import {useDebounce} from "@/lib/client/hooks/use-debounce";
import {ArrowDown, ArrowUp, Crown, Trash2} from "lucide-react";
import {ButtonGroup} from "@/lib/client/components/ui/button-group";
import {SearchSelect} from "@/lib/client/components/general/SearchSelect";
import {profileCustomSearchOptions} from "@/lib/client/react-query/query-options";
import {createMediaSelectItems} from "@/lib/client/components/general/media-type-options";
import {MediaTypeIcon, MediaTypeText} from "@/lib/client/components/media/base/MediaTypeIndicator";
import type {HighlightedMediaResolvedItem, HighlightedMediaTab} from "@/lib/types/profile-custom.types";
import {useSaveMediaOfYearMutation} from "@/lib/client/react-query/query-mutations/media-of-year.mutations";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";
import {
    isMediaOfYearEditable,
    MEDIA_OF_YEAR_BLURB_MAX_LENGTH,
    MEDIA_OF_YEAR_MAX_ITEMS,
    MEDIA_OF_YEAR_MIN_YEAR,
    type MediaOfYearGroup,
    type MediaOfYearItem,
} from "@/lib/types/media-of-year.types";


type DraftPick = Pick<MediaOfYearItem, "mediaId" | "mediaType" | "mediaName" | "mediaCover" | "isOverall"> & {
    blurb: string;
};


interface EditMediaOfYearDialogProps {
    open: boolean;
    currentYear: number;
    initialYear: number | null;
    activeMediaTypes: MediaType[];
    isCurrentYearUnlocked: boolean;
    existingYears: MediaOfYearGroup[];
    onOpenChange: (open: boolean) => void;
}


const toDraftPicks = (items: MediaOfYearItem[]): DraftPick[] =>
    items.map(({ mediaId, mediaType, mediaName, mediaCover, isOverall, blurb }) => ({
        mediaId, mediaType, mediaName, mediaCover, isOverall, blurb: blurb ?? "",
    }));


const getDefaultNewYear = (currentYear: number, isCurrentYearUnlocked: boolean, existingYears: MediaOfYearGroup[]) => {
    const used = new Set(existingYears.map((g) => g.year));
    const max = isCurrentYearUnlocked ? currentYear : currentYear - 1;
    for (let y = max; y >= MEDIA_OF_YEAR_MIN_YEAR; y--) {
        if (!used.has(y)) return y;
    }
    return max;
};


const parseStrictYear = (value: string) => (/^\d{4}$/.test(value.trim()) ? Number(value.trim()) : null);


export const EditMediaOfYearDialog = (props: EditMediaOfYearDialogProps) => {
    const { open, currentYear, initialYear, isCurrentYearUnlocked, activeMediaTypes, existingYears, onOpenChange } = props;

    const searchId = useId();
    const isAddingYear = initialYear === null;
    const saveMutation = useSaveMediaOfYearMutation();
    const maxEditableYear = isCurrentYearUnlocked ? currentYear : currentYear - 1;

    const [selectedYear, setSelectedYear] = useState<number>(() =>
        initialYear ?? getDefaultNewYear(currentYear, isCurrentYearUnlocked, existingYears),
    );

    const [yearInput, setYearInput] = useState(() => String(selectedYear));
    const [picks, setPicks] = useState<DraftPick[]>(() =>
        toDraftPicks(existingYears.find((g) => g.year === selectedYear)?.items ?? []),
    );

    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search, 350);
    const [searchTab, setSearchTab] = useState<HighlightedMediaTab>("overview");

    const { data: searchResults = [], isFetching, error: searchError } = useQuery({
        ...profileCustomSearchOptions(searchTab, debouncedSearch, true),
        enabled: open && debouncedSearch.trim().length >= 2,
    });

    const parsedInputYear = parseStrictYear(yearInput);
    const yearIsValid = parsedInputYear !== null && isMediaOfYearEditable(parsedInputYear, currentYear, isCurrentYearUnlocked);

    const selectedKeys = new Set(picks.map(toItemKey));
    const isAtLimit = picks.length >= MEDIA_OF_YEAR_MAX_ITEMS;

    const hasExistingForYear = existingYears.some((g) => g.year === selectedYear);
    const hasOverallPinned = Boolean(picks[0]?.isOverall);
    const mediaFilterItems = [{ label: "All active", value: "overview" }, ...createMediaSelectItems(activeMediaTypes)];

    const handleYearInputChange = (value: string) => {
        setYearInput(value);
        const parsed = parseStrictYear(value);
        if (parsed !== null && isMediaOfYearEditable(parsed, currentYear, isCurrentYearUnlocked)) {
            setSelectedYear(parsed);
            setPicks(toDraftPicks(existingYears.find((g) => g.year === parsed)?.items ?? []));
        }
    };

    const addItem = (item: HighlightedMediaResolvedItem) => {
        if (isAtLimit || selectedKeys.has(toItemKey(item))) return;
        setPicks((prev) => [...prev, { ...item, isOverall: false, blurb: "" }]);
    };

    const moveItem = (from: number, to: number) => {
        setPicks((prev) => {
            if (to < 0 || to >= prev.length || (prev[0]?.isOverall && (from === 0 || to === 0))) return prev;
            const next = [...prev];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved);
            return next;
        });
    };

    const toggleOverall = (idx: number) => {
        setPicks((prev) => {
            const target = prev[idx];
            if (!target) return prev;
            if (target.isOverall) return prev.map((item, i) => (i === idx ? { ...item, isOverall: false } : item));
            return [{ ...target, isOverall: true }, ...prev.filter((_, i) => i !== idx).map((item) => ({ ...item, isOverall: false }))];
        });
    };

    const handleDialogOpenChange = (nextOpen: boolean, ev: DialogRootChangeEventDetails) => {
        if (!nextOpen && (saveMutation.isPending || ev.reason === "escape-key")) {
            ev.cancel();
            if (ev.reason === "escape-key" && search.length > 0) setSearch("");
            return;
        }
        onOpenChange(nextOpen);
    };

    const handleSave = () => {
        if (!yearIsValid) return;

        saveMutation.mutate({
            data: {
                year: selectedYear,
                items: picks.map(({ mediaId, mediaType, isOverall, blurb }) => ({
                    mediaId, mediaType, isOverall, blurb: blurb.trim() || null,
                })),
            },
        }, {
            onSuccess: () => {
                toast.add({ type: "success", title: picks.length > 0 ? `Saved ${selectedYear} MOTY` : `Cleared ${selectedYear} MOTY` });
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={open} disablePointerDismissal onOpenChange={handleDialogOpenChange}>
            <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-2xl">
                <DialogHeader className="border-b px-5 py-4 pr-12">
                    <div className="flex items-center justify-between gap-3">
                        <DialogTitle className="flex items-center gap-2">
                            <Crown className="size-4 text-gold" aria-hidden="true"/>
                            {isAddingYear ? "Add a Year" : `Edit ${selectedYear} MOTY`}
                        </DialogTitle>
                        <span className="text-xs font-semibold tabular-nums text-brand">
                            {picks.length} / {MEDIA_OF_YEAR_MAX_ITEMS}
                        </span>
                    </div>
                    <DialogDescription>
                        Pick up to {MEDIA_OF_YEAR_MAX_ITEMS} favorites from your active media types, add optional 1-line blurbs, and crown one overall MOTY.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 scrollbar-thin">
                    {isAddingYear &&
                        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
                            <label htmlFor={`${searchId}-year`} className="text-xs font-semibold">Year</label>
                            <Input
                                id={`${searchId}-year`}
                                type="number"
                                value={yearInput}
                                max={maxEditableYear}
                                min={MEDIA_OF_YEAR_MIN_YEAR}
                                aria-invalid={!yearIsValid}
                                className="h-8 w-28 tabular-nums"
                                onChange={(e) => handleYearInputChange(e.target.value)}
                            />
                            <span className="text-xs text-muted-foreground">
                                {isCurrentYearUnlocked
                                    ? `Any year up to ${currentYear}`
                                    : `Backfill any past year up to ${currentYear - 1}`
                                }
                            </span>
                        </div>
                    }

                    <div className="space-y-2">
                        {picks.length === 0 ?
                            <div className="rounded-lg border border-dashed p-5 text-center text-sm text-muted-foreground">
                                No picks selected for {selectedYear} yet. Search your lists below to add up to {MEDIA_OF_YEAR_MAX_ITEMS} titles.
                            </div>
                            :
                            picks.map((pick, idx) => (
                                <PickSlotRow
                                    key={toItemKey(pick)}
                                    idx={idx}
                                    pick={pick}
                                    year={selectedYear}
                                    total={picks.length}
                                    hasOverallPinned={hasOverallPinned}
                                    onMove={moveItem}
                                    onToggleOverall={toggleOverall}
                                    onRemove={(i) => setPicks((prev) => prev.filter((_, pIdx) => pIdx !== i))}
                                    onUpdateBlurb={(i, blurb) => setPicks((prev) => prev.map((item, pIdx) => (pIdx === i ? { ...item, blurb } : item)))}
                                />
                            ))
                        }
                    </div>

                    <div className="space-y-3 rounded-xl border border-dashed p-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <label htmlFor={`${searchId}-search`} className="text-xs font-semibold">
                                {isAtLimit
                                    ? `All ${MEDIA_OF_YEAR_MAX_ITEMS} slots filled`
                                    : `Add from your library (${MEDIA_OF_YEAR_MAX_ITEMS - picks.length} left)`
                                }
                            </label>
                            {isAtLimit && <span className="text-xs text-muted-foreground">Remove a pick above to add another</span>}
                        </div>

                        <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
                            {activeMediaTypes.length > 1 &&
                                <Select
                                    value={searchTab}
                                    disabled={isAtLimit}
                                    items={mediaFilterItems}
                                    onValueChange={(value) => {
                                        if (value !== null) setSearchTab(value as HighlightedMediaTab);
                                    }}
                                >
                                    <SelectTrigger className="w-36 shrink-0 max-sm:w-full" aria-label="Filter media type">
                                        <SelectValue/>
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectGroup>
                                            {mediaFilterItems.map((item) =>
                                                <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>,
                                            )}
                                        </SelectGroup>
                                    </SelectContent>
                                </Select>
                            }

                            <SearchSelect
                                id={`${searchId}-search`}
                                search={search}
                                error={searchError}
                                disabled={isAtLimit}
                                items={searchResults}
                                getItemKey={toItemKey}
                                onSelect={addItem}
                                className="min-w-0 flex-1"
                                onSearchChange={setSearch}
                                getItemLabel={(item) => item.mediaName}
                                emptyMessage="No matching media found in your active lists."
                                isPending={isFetching || search !== debouncedSearch}
                                isItemDisabled={(item) => selectedKeys.has(toItemKey(item)) || isAtLimit}
                                placeholder={searchTab === "overview" ? "Search your active lists..." : `Search your ${searchTab} list...`}
                                renderItem={(item) =>
                                    <>
                                        <img alt="" src={item.mediaCover} className="h-12 w-8 shrink-0 rounded object-cover"/>
                                        <div className="min-w-0 flex-1">
                                            <div className="line-clamp-1 font-medium">{item.mediaName}</div>
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <MediaTypeIcon mediaType={item.mediaType} size={11}/>
                                                <MediaTypeText mediaType={item.mediaType}/>
                                                {item.releaseDate && <span>· {extractYear(item.releaseDate)}</span>}
                                            </div>
                                        </div>
                                        <span className="shrink-0 text-xs font-medium text-muted-foreground">
                                            {selectedKeys.has(toItemKey(item)) ? "Added" : isAtLimit ? "Full" : "Add"}
                                        </span>
                                    </>
                                }
                            />
                        </div>
                    </div>
                </div>

                <DialogFooter className="mx-0 mb-0 px-5 py-3.5">
                    <Button type="button" variant="outline" disabled={saveMutation.isPending} onClick={() => onOpenChange(false)}>
                        Cancel
                    </Button>
                    <Button type="button" onClick={handleSave} disabled={!yearIsValid || (!picks.length && !hasExistingForYear) || saveMutation.isPending}>
                        {saveMutation.isPending
                            ? "Saving…"
                            : picks.length === 0 && hasExistingForYear ? `Clear ${selectedYear}` : `Save ${selectedYear} picks`
                        }
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};


interface PickSlotRowProps {
    idx: number;
    year: number;
    total: number;
    pick: DraftPick;
    hasOverallPinned: boolean;
    onRemove: (idx: number) => void;
    onToggleOverall: (idx: number) => void;
    onMove: (from: number, to: number) => void;
    onUpdateBlurb: (idx: number, blurb: string) => void;
}


const PickSlotRow = ({ idx, year, total, pick, hasOverallPinned, onMove, onRemove, onUpdateBlurb, onToggleOverall }: PickSlotRowProps) => (
    <div className={cn("flex items-center gap-3 rounded-lg border bg-card p-2.5", pick.isOverall && "border-gold/60 bg-linear-to-r from-gold/10 via-card to-card")}>
        <ButtonGroup orientation="vertical" aria-label={`Reorder ${pick.mediaName}`}>
            <Button type="button" size="icon-xs" variant="outline" aria-label="Move item up" disabled={idx === 0 || (hasOverallPinned && idx === 1)}
                    onClick={() => onMove(idx, idx - 1)}>
                <ArrowUp/>
            </Button>
            <Button type="button" size="icon-xs" variant="outline" aria-label="Move item down" disabled={idx === total - 1 || pick.isOverall} onClick={() => onMove(idx, idx + 1)}>
                <ArrowDown/>
            </Button>
        </ButtonGroup>

        <img alt="" src={pick.mediaCover} className="h-14 w-9.5 shrink-0 rounded object-cover"/>

        <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold">{pick.mediaName}</span>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <MediaTypeIcon mediaType={pick.mediaType} size={12}/>
                    <MediaTypeText mediaType={pick.mediaType}/>
                </span>
            </div>
            <Input
                type="text"
                value={pick.blurb}
                className="h-7.5 text-xs"
                placeholder="Optional 1-line blurb..."
                maxLength={MEDIA_OF_YEAR_BLURB_MAX_LENGTH}
                aria-label={`Blurb for ${pick.mediaName}`}
                onChange={(e) => onUpdateBlurb(idx, e.target.value)}
            />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
            <Button
                size="sm"
                type="button"
                onClick={() => onToggleOverall(idx)}
                variant={pick.isOverall ? "secondary" : "outline"}
                title={pick.isOverall ? "Remove MOTY crown" : `Crown as ${year} MOTY`}
                className={cn("h-8 px-2.5 text-xs", pick.isOverall && "border border-gold/60 bg-gold/15 text-gold hover:bg-gold/25")}
            >
                <Crown className="size-3.5" aria-hidden="true"/>
                <span className="max-sm:hidden">{pick.isOverall ? "MOTY" : "Crown"}</span>
            </Button>
            <Button type="button" size="icon-sm" variant="destructiveGhost" aria-label={`Remove ${pick.mediaName}`} onClick={() => onRemove(idx)}>
                <Trash2/>
            </Button>
        </div>
    </div>
);
