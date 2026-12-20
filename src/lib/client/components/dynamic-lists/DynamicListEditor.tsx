import {MediaType} from "@/lib/utils/enums";
import React, {useId, useRef, useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {capitalize} from "@/lib/utils/formatting/text";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {ArrowDown, ArrowUp, Layers3, Save} from "lucide-react";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {useConfirmBlocker} from "@/lib/client/hooks/use-confirm-blocker";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MEDIA_FILTER_NAME_MAX_LENGTH} from "@/lib/utils/constants";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {FilterSelect} from "@/lib/client/components/general/FilterSelect";
import {Card, CardContent} from "@/lib/client/components/ui/card";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {ViewModeToggle} from "@/lib/client/components/media/browse/MediaBrowseToolbar";
import {DynamicListPreview} from "@/lib/client/components/dynamic-lists/DynamicListPreview";
import {dynamicListSpecSchema, type DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {DYNAMIC_LIST_SORT_OPTIONS} from "@/lib/client/components/dynamic-lists/dynamic-list.config";
import {useSaveDynamicListMutation} from "@/lib/client/react-query/query-mutations/dynamic-lists.mutations";
import {dynamicListEditorFiltersOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";
import {Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import {MediaBrowseFilterMenu, type FilterMenuView} from "@/lib/client/components/media/browse/MediaBrowseFilterMenu";
import {pruneFiltersForMediaTypes} from "@/lib/client/components/media/browse/media-filter.utils";


interface DynamicListEditorProps {
    listId?: number;
    onCancel: () => void;
    initialSpec: DynamicListSpec;
    onSaved: (listId: number) => void;
    startingPoint?: (disabled: boolean, id: string) => React.ReactNode;
}


export const DynamicListEditor = ({ listId, initialSpec, onSaved, onCancel, startingPoint }: DynamicListEditorProps) => {
    const fieldId = useId();
    const { currentUser } = useAuth();
    const filterPanelRef = useRef<HTMLDivElement>(null);
    const [spec, setSpec] = useState(initialSpec);
    const saveMutation = useSaveDynamicListMutation(listId);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [filterView, setFilterView] = useState<FilterMenuView>({ view: "menu" });

    useConfirmBlocker({
        variant: "destructive",
        title: "Discard your changes?",
        confirmLabel: "Discard changes",
        description: "Your unsaved list changes will be lost.",
        when: JSON.stringify(spec) !== JSON.stringify(initialSpec) && !saveMutation.isPending && !saveMutation.isSuccess,
    });

    const filterOptions = useQuery({
        ...dynamicListEditorFiltersOptions(spec.mediaTypes),
        enabled: spec.mediaTypes === "all" || spec.mediaTypes.length > 0,
    });

    const activeMediaTypes = getActiveMediaTypes(currentUser!.settings);
    const filterMediaTypes = spec.mediaTypes === "all" ? activeMediaTypes : spec.mediaTypes;

    const selectableMediaTypes = ALL_MEDIA_TYPES.filter(type => activeMediaTypes.includes(type)
        || (spec.mediaTypes !== "all" && spec.mediaTypes.includes(type)));

    const updateFilters = (patch: Partial<DynamicListSpec["filters"]>) => {
        setSpec(current => ({ ...current, filters: { ...current.filters, ...patch } }));
    };

    const handleEditView = (nextView: FilterMenuView) => {
        setFilterView(nextView);
        filterPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };

    const handleSubmit = (ev: React.SubmitEvent) => {
        ev.preventDefault();
        if (saveMutation.isPending) return;

        const result = dynamicListSpecSchema.safeParse(spec);
        const nextErrors: Record<string, string> = {};
        if (!result.success) {
            for (const issue of result.error.issues) {
                const path = issue.path.join(".");
                if (!nextErrors[path]) nextErrors[path] = issue.message;
            }
        }
        setErrors(nextErrors);

        if (result.success) {
            saveMutation.mutate(result.data, { onSuccess: saved => onSaved(saved.id) });
        }
    };

    const handleMediaTypesChange = (values: string[]) => {
        const mediaTypes = values.includes("all") && spec.mediaTypes !== "all"
            ? "all" : values.filter(value => value !== "all") as MediaType[];

        setSpec(current => {
            if (mediaTypes === "all" || mediaTypes.length === 0) {
                return { ...current, mediaTypes };
            }

            return {
                ...current,
                mediaTypes,
                filters: {
                    ...current.filters,
                    ...pruneFiltersForMediaTypes(current.filters, mediaTypes),
                },
            };
        });
    };

    return (
        <div className="flex flex-col gap-6 pt-5 pb-8 sm:gap-8 sm:pt-7">
            <PageHeader
                eyebrow={<ListsBackLink username={currentUser!.name}/>}
                description="Build rules with the same filter menu used across your tracking lists and collections."
                title={listId === undefined ? "Create a dynamic list" : "Edit dynamic list"}
                action={startingPoint?.(saveMutation.isPending, `${fieldId}-starting-point`)}
            />

            <form aria-label="Dynamic list editor" noValidate onSubmit={handleSubmit} className="flex flex-col gap-6">
                <FieldSet
                    disabled={saveMutation.isPending}
                    className="grid min-w-0 items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)] xl:gap-6"
                >
                    <FieldLegend className="sr-only">
                        Dynamic list rules
                    </FieldLegend>

                    <div className="flex min-w-0 flex-col gap-5 lg:col-start-2">
                        <Card className="bg-card">
                            <CardContent className="flex flex-col gap-4">
                                <div className="grid gap-4 sm:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
                                    <Field data-invalid={!!errors.title}>
                                        <FieldLabel htmlFor={`${fieldId}-title`}>
                                            List name
                                        </FieldLabel>
                                        <Input
                                            autoComplete="off"
                                            value={spec.title}
                                            id={`${fieldId}-title`}
                                            className="font-medium"
                                            aria-invalid={!!errors.title}
                                            maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
                                            placeholder="A name for this corner of your library"
                                            onChange={event => setSpec(curr => ({ ...curr, title: event.target.value }))}
                                        />
                                        <FieldError>{errors.title}</FieldError>
                                    </Field>

                                    <Field data-invalid={!!errors["filters.search"]}>
                                        <FieldLabel htmlFor={`${fieldId}-search`}>
                                            Title contains
                                        </FieldLabel>
                                        <SearchInput
                                            placeholder="Any title..."
                                            id={`${fieldId}-search`}
                                            value={spec.filters.search ?? ""}
                                            maxLength={MEDIA_FILTER_NAME_MAX_LENGTH}
                                            aria-invalid={!!errors["filters.search"]}
                                            onChange={event => updateFilters({
                                                search: event.target.value.trim() ? event.target.value : undefined,
                                            })}
                                        />
                                        <FieldError>{errors["filters.search"]}</FieldError>
                                    </Field>
                                </div>

                                <FieldSet data-invalid={!!errors.mediaTypes} className="gap-2">
                                    <FieldLegend variant="label" id={`${fieldId}-media`} className="mb-0">
                                        Media types
                                    </FieldLegend>
                                    <ToggleGroup
                                        multiple
                                        size="sm"
                                        variant="brand"
                                        className="max-w-full flex-wrap"
                                        aria-invalid={!!errors.mediaTypes}
                                        aria-labelledby={`${fieldId}-media`}
                                        onValueChange={handleMediaTypesChange}
                                        value={spec.mediaTypes === "all" ? ["all"] : spec.mediaTypes}
                                    >
                                        <ToggleGroupItem
                                            value="all"
                                            className="aria-pressed:border-brand/45 aria-pressed:bg-brand/10"
                                        >
                                            <Layers3 data-icon="inline-start"/>
                                            All media
                                        </ToggleGroupItem>
                                        {selectableMediaTypes.map(type =>
                                            <ToggleGroupItem
                                                key={type}
                                                value={type}
                                                className="aria-pressed:border-brand/45 aria-pressed:bg-brand/10 aria-pressed:text-foreground"
                                            >
                                                <MainThemeIcon type={type} className="size-3.5"/>
                                                {capitalize(type)}
                                            </ToggleGroupItem>
                                        )}
                                    </ToggleGroup>
                                    <FieldDescription>
                                        Only active tracking lists contribute matching titles.
                                    </FieldDescription>
                                    <FieldError>{errors.mediaTypes}</FieldError>
                                </FieldSet>

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <FieldLabel htmlFor={`${fieldId}-sort`} className="text-xs text-muted-foreground">
                                            Default sort
                                        </FieldLabel>
                                        <FilterSelect
                                            className="w-44"
                                            id={`${fieldId}-sort`}
                                            value={spec.sort.field}
                                            options={DYNAMIC_LIST_SORT_OPTIONS}
                                            onChange={value => setSpec(curr => ({
                                                ...curr,
                                                sort: { ...curr.sort, field: value as DynamicListSpec["sort"]["field"] },
                                            }))}
                                        />
                                        <ToggleGroup
                                            spacing={0}
                                            variant="brand"
                                            aria-label="Sort order"
                                            value={[spec.sort.direction]}
                                            onValueChange={values => values[0] && setSpec(curr => ({
                                                ...curr,
                                                sort: { ...curr.sort, direction: values[0] as "asc" | "desc" },
                                            }))}
                                        >
                                            <ToggleGroupItem value="asc" aria-label="Ascending" title="Ascending">
                                                <ArrowUp/>
                                            </ToggleGroupItem>
                                            <ToggleGroupItem value="desc" aria-label="Descending" title="Descending">
                                                <ArrowDown/>
                                            </ToggleGroupItem>
                                        </ToggleGroup>
                                    </div>

                                    <ViewModeToggle
                                        isGrid={spec.display === "grid"}
                                        onGridClick={() => setSpec(curr => ({
                                            ...curr,
                                            display: curr.display === "grid" ? "table" : "grid",
                                        }))}
                                    />
                                </div>
                            </CardContent>
                        </Card>

                        <DynamicListPreview
                            spec={spec}
                            activeView={filterView}
                            onEditView={handleEditView}
                            activeMediaTypes={activeMediaTypes}
                            onRemoveFilter={({ hideCommon: _hc, library: _lib, mediaType: _mt, ...patch }) => updateFilters(patch)}
                            onClearAll={() => {
                                setSpec(curr => ({ ...curr, filters: {} }));
                                setFilterView({ view: "menu" });
                            }}
                        />
                    </div>

                    <div ref={filterPanelRef} className="min-w-0 lg:sticky lg:top-22 lg:col-start-1 lg:row-start-1">
                        <MediaBrowseFilterMenu
                            mode="docked"
                            personal={true}
                            view={filterView}
                            filters={spec.filters}
                            error={filterOptions.error}
                            onViewChange={setFilterView}
                            isPending={filterOptions.isPending}
                            onRetry={() => void filterOptions.refetch()}
                            searchSource={{ type: "tracking", username: currentUser!.name }}
                            onApply={({ hideCommon: _hc, ...patch }) => updateFilters(patch)}
                            options={{
                                mediaTypes: filterMediaTypes,
                                activityYears: filterOptions.data?.activityYears,
                                mediaFilters: filterOptions.data?.mediaFilters ?? {},
                            }}
                        />
                    </div>
                </FieldSet>

                <div className="sticky bottom-0 flex flex-col gap-3 border-t bg-background/95 py-4 backdrop-blur-sm">
                    {saveMutation.isError &&
                        <Alert variant="destructive">
                            <AlertDescription>
                                We couldn’t save this list. Your changes are still here; try again.
                            </AlertDescription>
                        </Alert>
                    }

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        {Object.keys(errors).length > 0 ?
                            <p className="text-xs text-destructive">
                                Check the highlighted fields before saving.
                            </p>
                            :
                            <p className="text-xs text-muted-foreground">
                                All active rules combine with <strong className="font-medium text-foreground">AND</strong>.
                            </p>
                        }

                        <div className="ml-auto flex items-center gap-2">
                            <Button type="button" variant="outline" disabled={saveMutation.isPending} onClick={onCancel}>
                                Cancel
                            </Button>
                            <LoadingButton
                                type="submit"
                                isLoading={saveMutation.isPending}
                                icon={<Save data-icon="inline-start"/>}
                            >
                                {listId === undefined ? "Create dynamic list" : "Save changes"}
                            </LoadingButton>
                        </div>
                    </div>
                </div>
            </form>
        </div>
    );
};
