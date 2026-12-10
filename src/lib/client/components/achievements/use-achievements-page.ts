import {useEffect, useRef, useState} from "react";
import {useLocation} from "@tanstack/react-router";
import {AchievementCategory} from "@/lib/utils/enums";
import {AchCard, AchPageData} from "@/lib/types/query.options.types";
import {ACHIEVEMENT_CATEGORY_LABELS, getRaritySortValue, isRareAchievement, NON_MEDIA_ACHIEVEMENT_CATEGORIES} from "@/lib/utils/achievements";
import {useReorderPinnedAchievementsMutation, useTogglePinnedAchievementMutation} from "@/lib/client/react-query/query-mutations/user.mutations";


export type AchievementStatusFilter = "all" | "unlocked" | "locked" | "rare";
export type AchievementCategoryFilter = "all" | "pinned" | AchievementCategory;
type AchievementSortMode = "default" | "closest" | "rarest" | "recent" | "common";


interface AchievementCategoryStats {
    total: number;
    unlocked: number;
}


export interface AchievementCategoryGroup {
    items: AchCard[];
    totalCount: number;
    unlockedCount: number;
    category: AchievementCategory;
}


type BuildOrderParams = {
    search: string;
    items: AchCard[];
    pinnedCodeNames: string[];
    revealAllSecrets: boolean;
    sortMode: AchievementSortMode;
    category: AchievementCategoryFilter;
    statusFilter: AchievementStatusFilter;
    availableCategories: AchievementCategory[];
}


const PAGE_SIZE = 24;


const ALL_SORT_ITEMS: Record<AchievementSortMode, { value: AchievementSortMode; label: string }> = {
    default: { value: "default", label: "Default" },
    closest: { value: "closest", label: "Closest to unlock" },
    rarest: { value: "rarest", label: "Rarest first" },
    recent: { value: "recent", label: "Recently unlocked" },
    common: { value: "common", label: "Most common" },
};


const SORT_MODES_BY_STATUS: Record<AchievementStatusFilter, readonly AchievementSortMode[]> = {
    all: ["default", "closest", "rarest", "recent", "common"],
    unlocked: ["recent", "rarest", "common", "default"],
    locked: ["closest", "default", "rarest", "common"],
    rare: ["rarest", "recent", "closest", "default"],
};


const PINNED_SORT_MODES: readonly AchievementSortMode[] = ["default", "rarest", "recent", "common"];


const sortAchievements = (
    list: AchCard[],
    sortMode: AchievementSortMode,
    pinnedIndex?: Map<string, number>,
    categoryOrder?: Map<AchievementCategory, number>,
) => [...list].sort((a, b) => {
    if (sortMode === "default" && pinnedIndex) {
        return (pinnedIndex.get(a.codeName) ?? Number.MAX_SAFE_INTEGER) - (pinnedIndex.get(b.codeName) ?? Number.MAX_SAFE_INTEGER);
    }

    if (sortMode === "closest") {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return b.progress - a.progress || getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity);
    }

    if (sortMode === "rarest") {
        return getRaritySortValue(a.rarity) - getRaritySortValue(b.rarity) || a.sortOrder - b.sortOrder;
    }

    if (sortMode === "common") {
        return (b.rarity ?? -1) - (a.rarity ?? -1) || a.sortOrder - b.sortOrder;
    }

    if (sortMode === "recent") {
        if (a.completed !== b.completed) return a.completed ? -1 : 1;
        return (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
    }

    if (a.completed !== b.completed) return a.completed ? -1 : 1;

    if (categoryOrder && a.category !== b.category) {
        return (categoryOrder.get(a.category) ?? Number.MAX_SAFE_INTEGER)
            - (categoryOrder.get(b.category) ?? Number.MAX_SAFE_INTEGER);
    }

    return a.sortOrder - b.sortOrder;
});


function buildOrderedAchievements(params: BuildOrderParams) {
    const { items, availableCategories, pinnedCodeNames, category, statusFilter, sortMode, search, revealAllSecrets } = params;

    const query = search.trim().toLowerCase();
    const pinnedSet = new Set(pinnedCodeNames);
    const isPinnedCategory = category === "pinned";

    const pinnedIndex = isPinnedCategory
        ? new Map(pinnedCodeNames.map((code, index) => [code, index]))
        : undefined;

    const categoryItems = items.filter((item) => {
        if (category === "all") return true;
        if (isPinnedCategory) return pinnedSet.has(item.codeName);
        return item.category === category;
    });

    const filteredItems = categoryItems.filter((item) => {
        if (statusFilter === "unlocked" && !item.completed) return false;
        if (statusFilter === "locked" && item.completed) return false;
        if (statusFilter === "rare" && !isRareAchievement(item.rarity)) return false;

        if (!query) return true;

        const searchable = item.secret && !item.completed && !revealAllSecrets
            ? `hidden secret ${ACHIEVEMENT_CATEGORY_LABELS[item.category]}`
            : `${item.name} ${item.description} ${item.metadata?.label ?? ""} ${ACHIEVEMENT_CATEGORY_LABELS[item.category]}`;

        return searchable.toLowerCase().includes(query);
    });

    const shouldGroupByCategory = category === "all" && sortMode === "default" && !query;

    if (shouldGroupByCategory) {
        return {
            shouldGroupByCategory: true,
            shouldSplitHiddenFlat: false,
            orderedItems: availableCategories.flatMap((cat) =>
                sortAchievements(filteredItems.filter((item) => item.category === cat), sortMode),
            ),
        };
    }

    const categoryOrder = category === "all"
        ? new Map(availableCategories.map((cat, index) => [cat, index]))
        : undefined;
    const sorted = sortAchievements(filteredItems, sortMode, pinnedIndex, categoryOrder);
    const shouldSplitHiddenFlat = sortMode === "default" && statusFilter !== "unlocked" && !isPinnedCategory;

    if (!shouldSplitHiddenFlat) {
        return {
            orderedItems: sorted,
            shouldGroupByCategory: false,
            shouldSplitHiddenFlat: false,
        };
    }

    const mainItems = sorted.filter((item) => !item.secret || item.completed);
    const hiddenItems = sorted.filter((item) => item.secret && !item.completed);

    return {
        shouldSplitHiddenFlat: true,
        shouldGroupByCategory: false,
        orderedItems: [...mainItems, ...hiddenItems],
    };
}


interface UseAchievementsPageParams {
    apiData: AchPageData;
    activeTab: AchievementCategoryFilter;
    onNavigateCategory: (next: AchievementCategoryFilter) => void;
}


export type AchievementsPageView = ReturnType<typeof useAchievementsPage>;


export function useAchievementsPage({ apiData, activeTab, onNavigateCategory }: UseAchievementsPageParams) {
    const togglePin = useTogglePinnedAchievementMutation();
    const reorderPins = useReorderPinnedAchievementsMutation();
    const locationHash = useLocation({ select: (loc) => loc.hash });

    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [compareMode, setCompareMode] = useState(false);
    const toolbarRef = useRef<HTMLDivElement | null>(null);
    const pendingScrollCodeRef = useRef<string | null>(null);

    const [revealAllSecrets, setRevealAllSecrets] = useState(false);
    const [sortMode, setSortMode] = useState<AchievementSortMode>("default");
    const [statusFilter, setStatusFilter] = useState<AchievementStatusFilter>("all");
    const [highlight, setHighlight] = useState<{ code: string; seq: number } | null>(null);
    const [collapsedCategories, setCollapsedCategories] = useState<Set<AchievementCategory>>(() => new Set());

    const pinnedSet = new Set(apiData.pinnedCodeNames);
    const perfectSet = new Set(apiData.summary.perfectCategories);
    const canCompare = apiData.items.some((item) => item.viewerProgress !== null);

    const pinMutationPending = togglePin.isPending || reorderPins.isPending;

    const availableCategories: AchievementCategory[] = [
        ...apiData.userActivatedMediaTypes,
        ...NON_MEDIA_ACHIEVEMENT_CATEGORIES,
    ];

    const currentCategory: AchievementCategoryFilter = activeTab === "pinned" && apiData.isOwner
        ? "pinned"
        : activeTab !== "all" && activeTab !== "pinned" && availableCategories.includes(activeTab)
            ? activeTab : "all";

    const effectiveStatusFilter: AchievementStatusFilter = currentCategory === "pinned"
        && (statusFilter === "locked" || statusFilter === "unlocked")
        ? "all"
        : statusFilter;

    const allowedSortModes = currentCategory === "pinned" ? PINNED_SORT_MODES : SORT_MODES_BY_STATUS[effectiveStatusFilter];
    const effectiveSortMode: AchievementSortMode = allowedSortModes.includes(sortMode) ? sortMode : allowedSortModes[0];
    const sortItems = allowedSortModes.map((mode) => ALL_SORT_ITEMS[mode]);

    const { orderedItems, shouldGroupByCategory, shouldSplitHiddenFlat } = buildOrderedAchievements({
        search,
        revealAllSecrets,
        availableCategories,
        items: apiData.items,
        category: currentCategory,
        sortMode: effectiveSortMode,
        statusFilter: effectiveStatusFilter,
        pinnedCodeNames: apiData.pinnedCodeNames,
    });

    const totalPages = shouldGroupByCategory ? 1 : Math.max(1, Math.ceil(orderedItems.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);

    const pageItems = shouldGroupByCategory
        ? orderedItems
        : orderedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

    const navContext = {
        search,
        currentCategory,
        revealAllSecrets,
        effectiveSortMode,
        availableCategories,
        onNavigateCategory,
        items: apiData.items,
        statusFilter: effectiveStatusFilter,
        pinnedCodeNames: apiData.pinnedCodeNames,
    };

    const latestNavContextRef = useRef(navContext);
    latestNavContextRef.current = navContext;

    // Handle hash navigation (e.g. from Profile Showcase or Live Unlock Toast)
    useEffect(() => {
        const cleanHash = locationHash.replace(/^#/, "");
        if (!cleanHash.startsWith("ach-")) return;

        const codeName = cleanHash.slice(4);

        const frame = requestAnimationFrame(() => {
            const el = document.getElementById(`ach-${codeName}`);
            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "center" });
                setHighlight((prev) => ({ code: codeName, seq: (prev?.seq ?? 0) + 1 }));
                return;
            }

            const ctx = latestNavContextRef.current;
            const target = ctx.items.find((item) => item.codeName === codeName);
            if (!target) return;

            const targetInCurrentCategory = ctx.currentCategory === "all"
                || (ctx.currentCategory === "pinned"
                    ? ctx.pinnedCodeNames.includes(codeName)
                    : ctx.currentCategory === target.category);

            const nextCategory: AchievementCategoryFilter = targetInCurrentCategory
                ? ctx.currentCategory
                : target.category;

            if (!targetInCurrentCategory) {
                ctx.onNavigateCategory(target.category);
            }

            setCollapsedCategories((prev) => {
                if (!prev.has(target.category)) return prev;
                const next = new Set(prev);
                next.delete(target.category);
                return next;
            });

            if (ctx.search) setSearch("");
            if (ctx.statusFilter !== "all") setStatusFilter("all");

            const nextOrdered = buildOrderedAchievements({
                search: "",
                items: ctx.items,
                statusFilter: "all",
                category: nextCategory,
                sortMode: ctx.effectiveSortMode,
                pinnedCodeNames: ctx.pinnedCodeNames,
                revealAllSecrets: ctx.revealAllSecrets,
                availableCategories: ctx.availableCategories,
            });

            const idx = nextOrdered.orderedItems.findIndex((item) => item.codeName === codeName);
            setPage(nextOrdered.shouldGroupByCategory || idx < 0 ? 1 : Math.floor(idx / PAGE_SIZE) + 1);

            pendingScrollCodeRef.current = codeName;
            setHighlight((prev) => ({ code: codeName, seq: (prev?.seq ?? 0) + 1 }));
        });
        return () => cancelAnimationFrame(frame);
    }, [locationHash]);

    // Scroll to target achievement once filter/category/page updates have rendered it
    useEffect(() => {
        const targetCode = pendingScrollCodeRef.current;
        if (!targetCode) return;

        const el = document.getElementById(`ach-${targetCode}`);
        if (!el) return;

        pendingScrollCodeRef.current = null;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, [highlight, currentCategory, statusFilter, search, safePage, collapsedCategories]);

    // Clear temp card highlight ring
    useEffect(() => {
        if (!highlight) return;
        const timer = setTimeout(() => setHighlight(null), 2200);

        return () => clearTimeout(timer);
    }, [highlight]);

    const categoryStats = new Map<AchievementCategory, AchievementCategoryStats>(
        availableCategories.map((category) => {
            const allInCat = apiData.items.filter((item) => item.category === category);

            return [category, {
                unlocked: allInCat.filter((item) => item.completed).length,
                total: allInCat.length,
            }];
        }),
    );

    const visibleHiddenLockedCount = orderedItems.filter((item) => item.secret && !item.completed).length;

    const groupedCategories: AchievementCategoryGroup[] = shouldGroupByCategory
        ? availableCategories.map((category) => {
            const stats = categoryStats.get(category) ?? { unlocked: 0, total: 0 };
            return {
                category,
                totalCount: stats.total,
                unlockedCount: stats.unlocked,
                items: pageItems.filter((item) => item.category === category),
            };
        }).filter((group) => group.items.length > 0)
        : [];

    const allGroupsCollapsed = groupedCategories.length > 0
        && groupedCategories.every((group) => collapsedCategories.has(group.category));

    const flatMainItems = !shouldGroupByCategory && shouldSplitHiddenFlat
        ? pageItems.filter((item) => !item.secret || item.completed)
        : !shouldGroupByCategory ? pageItems : [];

    const flatHiddenItems = !shouldGroupByCategory && shouldSplitHiddenFlat
        ? pageItems.filter((item) => item.secret && !item.completed)
        : [];

    const handleSearchChange = (value: string) => {
        setSearch(value);
        setPage(1);
    };

    const handleSortChange = (nextSort: AchievementSortMode) => {
        setSortMode(nextSort);
        setPage(1);
    };

    const handleStatusChange = (nextStatus: AchievementStatusFilter) => {
        setStatusFilter(nextStatus);
        setPage(1);

        const nextAllowed = currentCategory === "pinned" ? PINNED_SORT_MODES : SORT_MODES_BY_STATUS[nextStatus];
        setSortMode((prev) => (nextAllowed.includes(prev) ? prev : nextAllowed[0]));
    };

    const handleCategoryChange = (next: AchievementCategoryFilter) => {
        setPage(1);
        if (next === "pinned") {
            setStatusFilter((prev) => (prev === "locked" || prev === "unlocked" ? "all" : prev));
            setSortMode((prev) => (PINNED_SORT_MODES.includes(prev) ? prev : PINNED_SORT_MODES[0]));
        }
        onNavigateCategory(next);
    };

    const handlePageChange = (nextPage: number) => {
        setPage(nextPage);
        toolbarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const toggleCategoryCollapsed = (category: AchievementCategory) => {
        setCollapsedCategories((prev) => {
            const next = new Set(prev);

            if (next.has(category)) next.delete(category);
            else next.add(category);

            return next;
        });
    };

    const toggleAllGroupsCollapsed = () => {
        setCollapsedCategories(allGroupsCollapsed ? new Set() : new Set(groupedCategories.map((group) => group.category)));
    };

    const toggleRevealAllSecrets = () => {
        setRevealAllSecrets((prev) => !prev);
    };

    const handleTogglePin = (codeName: string) => {
        togglePin.mutate(codeName);
    };

    const handleMovePin = (codeName: string, direction: "prev" | "next") => {
        const currentIndex = apiData.pinnedCodeNames.indexOf(codeName);
        if (currentIndex < 0) return;

        const targetIndex = direction === "prev" ? currentIndex - 1 : currentIndex + 1;
        if (targetIndex < 0 || targetIndex >= apiData.pinnedCodeNames.length) return;

        const nextOrder = [...apiData.pinnedCodeNames];
        [nextOrder[currentIndex], nextOrder[targetIndex]] = [nextOrder[targetIndex], nextOrder[currentIndex]];

        reorderPins.mutate(nextOrder);
    };

    const tabs = {
        perfectSet,
        categoryStats,
        currentCategory,
        availableCategories,
        handleCategoryChange,
    };

    const toolbar = {
        search,
        sortItems,
        toolbarRef,
        canCompare,
        compareMode,
        setCompareMode,
        handleSortChange,
        revealAllSecrets,
        handleSearchChange,
        handleStatusChange,
        allGroupsCollapsed,
        toggleRevealAllSecrets,
        visibleHiddenLockedCount,
        toggleAllGroupsCollapsed,
        sortMode: effectiveSortMode,
        statusFilter: effectiveStatusFilter,
        isPinnedTab: currentCategory === "pinned",
        showCollapseAll: groupedCategories.length > 1,
    };

    const list = {
        search,
        pinnedSet,
        compareMode,
        flatMainItems,
        handleMovePin,
        currentCategory,
        flatHiddenItems,
        handleTogglePin,
        revealAllSecrets,
        groupedCategories,
        effectiveSortMode,
        pinMutationPending,
        collapsedCategories,
        shouldGroupByCategory,
        toggleCategoryCollapsed,
        visibleHiddenLockedCount,
        statusFilter: effectiveStatusFilter,
        isEmpty: orderedItems.length === 0,
        highlightedCode: highlight?.code ?? null,
    };

    const pagination = {
        totalPages,
        currentPage: safePage,
        onChangePage: handlePageChange,
    };

    return { tabs, toolbar, list, pagination };
}
