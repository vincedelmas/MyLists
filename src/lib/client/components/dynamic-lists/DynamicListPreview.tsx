import {useQuery} from "@tanstack/react-query";
import type {MediaType} from "@/lib/utils/enums";
import {Button} from "@/lib/client/components/ui/button";
import {useDebounce} from "@/lib/client/hooks/use-debounce";
import {formatNumber} from "@/lib/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {ListCoverStrip} from "@/lib/client/components/lists/ListCoverStrip";
import {DynamicListBadges} from "@/lib/client/components/dynamic-lists/DynamicListBadges";
import type {FilterMenuView} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {dynamicListSpecSchema, type DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {dynamicListSummaryOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";
import {buildBrowseFilterPills, CompoundPill} from "@/lib/client/components/media/browse/AppliedFilters";
import type {BrowseFilterPatch} from "@/lib/client/components/media/browse/media-filter.utils";


interface DynamicListPreviewProps {
    spec: DynamicListSpec;
    onClearAll: () => void;
    activeView: FilterMenuView;
    activeMediaTypes: readonly MediaType[];
    onEditView: (view: FilterMenuView) => void;
    onRemoveFilter: (patch: BrowseFilterPatch) => void;
}


export const DynamicListPreview = ({ spec, activeMediaTypes, activeView, onEditView, onRemoveFilter, onClearAll }: DynamicListPreviewProps) => {
    const countSpecKey = JSON.stringify({
        sort: spec.sort,
        filters: spec.filters,
        mediaTypes: spec.mediaTypes,
    });
    const debouncedKey = useDebounce(countSpecKey, 300);
    const debouncedCountSpec: DynamicListSpec = {
        version: 2,
        display: "grid",
        title: "Dynamic list",
        ...(JSON.parse(debouncedKey) as Pick<DynamicListSpec, "sort" | "filters" | "mediaTypes">),
    };
    const countValidation = dynamicListSpecSchema.safeParse(debouncedCountSpec);
    const countIsCurrent = countSpecKey === debouncedKey && countValidation.success;
    const summarySpec = countValidation.success ? countValidation.data : debouncedCountSpec;
    const countQuery = useQuery({ ...dynamicListSummaryOptions(summarySpec), enabled: countValidation.success });

    const preview = countIsCurrent ? countQuery.data : undefined;
    const totalLabel = preview ? formatNumber(preview.total) : DEFAULT_DASH_FALLBACK;
    const titleLabel = preview?.total === 1 ? "title" : "titles";

    const singleMediaType = spec.mediaTypes !== "all" && spec.mediaTypes.length === 1 ? spec.mediaTypes[0] : undefined;
    const pills = buildBrowseFilterPills({
        activeView,
        onEditView,
        singleMediaType,
        filters: spec.filters,
        onRemove: onRemoveFilter,
    });

    return (
        <div className="flex min-w-0 flex-col gap-5" aria-label="Preview dynamic list">
            <Card className="bg-card">
                <CardHeader className="gap-y-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-baseline gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                                Active rules
                            </span>
                            <span className="text-xs text-muted-foreground" aria-hidden="true">·</span>
                            <span
                                aria-live="polite"
                                aria-busy={!countIsCurrent || countQuery.isFetching}
                                className="inline-flex items-baseline gap-1 text-xs text-muted-foreground"
                            >
                                <span className="text-sm font-semibold tabular-nums text-foreground">
                                    {totalLabel}
                                </span>
                                {titleLabel}
                            </span>
                        </div>
                        {pills.length > 0 &&
                            <span className="text-[11px] text-muted-foreground">
                                Click a pill to edit
                            </span>
                        }
                    </div>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-1.5">
                    {pills.length > 0 ?
                        <>
                            {pills.map(pill =>
                                <CompoundPill key={pill.key} pill={pill}/>
                            )}
                            <Button
                                size="xs"
                                type="button"
                                variant="ghost"
                                onClick={onClearAll}
                                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground max-sm:h-9 max-sm:px-3 max-sm:text-sm"
                            >
                                Clear all
                            </Button>
                        </>
                        :
                        <p className="text-xs text-muted-foreground">
                            No filter rules — matches every title in the selected tracking lists.
                        </p>
                    }
                </CardContent>
            </Card>

            <div className="flex min-w-0 flex-col gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    How this list appears in your library
                </span>

                <Card className="min-w-0 gap-0 bg-card py-0 sm:flex-row">
                    <ListCoverStrip covers={preview?.covers ?? []}/>
                    <div className="flex min-w-0 flex-1 flex-col gap-3 py-4 sm:py-5">
                        <CardHeader className="min-w-0 gap-y-1.5">
                            <CardTitle className="truncate">
                                {spec.title.trim() || "Untitled dynamic list"}
                            </CardTitle>
                            <CardDescription>
                                {totalLabel} media
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="min-w-0">
                            <DynamicListBadges
                                spec={spec}
                                activeMediaTypes={activeMediaTypes}
                            />
                        </CardContent>
                    </div>
                </Card>

                {countQuery.isError &&
                    <Alert variant="destructive">
                        <AlertDescription className="flex items-center justify-between gap-2">
                            <span>We couldn’t count matching media.</span>
                            <Button type="button" variant="ghost" size="xs" onClick={() => void countQuery.refetch()}>
                                Try again
                            </Button>
                        </AlertDescription>
                    </Alert>
                }
            </div>
        </div>
    );
};
