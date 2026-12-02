import {useId} from "react";
import {cn} from "@/lib/utils/classnames";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {getFeelingList} from "@/lib/client/ratings";
import {Badge} from "@/lib/client/components/ui/badge";
import {createFileRoute} from "@tanstack/react-router";
import {Switch} from "@/lib/client/components/ui/switch";
import {handleServerFormErrors} from "@/lib/client/forms";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {LayoutGrid, List, TriangleAlert} from "lucide-react";
import {Separator} from "@/lib/client/components/ui/separator";
import {FormError} from "@/lib/client/components/forms/FormError";
import {RadioGroup} from "@/lib/client/components/ui/radio-group";
import {ListSettings, mediaListSettingsSchema} from "@/lib/schemas";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {Controller, FormProvider, useForm, useWatch} from "react-hook-form";
import {FormSwitchField} from "@/lib/client/components/forms/FormSwitchField";
import {RadioOptionCard} from "@/lib/client/components/forms/RadioOptionCard";
import {ApiProviderType, MediaType, RatingSystemType} from "@/lib/utils/enums";
import {SEARCH_PROVIDERS} from "@/lib/client/components/navbar/navbar-search";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {SettingsUnsavedBar} from "@/lib/client/components/user-settings/SettingsUnsavedBar";
import {useListSettingsMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {ALL_MEDIA_TYPES, RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet, FieldTitle} from "@/lib/client/components/ui/field";


export const Route = createFileRoute("/_main/_private/settings/_layout/lists")({
    component: ListsDisplaySettingsPage,
});


const FEELING_PREVIEW_ITEMS = getFeelingList({ size: 13 }).slice(1);
const NOTIFICATION_TYPES = new Set<MediaType>(RELEASE_NOTIFICATION_MEDIA_TYPES);
const TOGGLEABLE_MEDIA_TYPES = [MediaType.ANIME, MediaType.GAMES, MediaType.BOOKS, MediaType.MANGA] as const;
const MATRIX_GRID_CLASS = "grid grid-cols-[minmax(0,1fr)_5.75rem_5rem] items-center px-4 sm:grid-cols-[minmax(0,1fr)_7.5rem_6.5rem]";

type ToggleableMediaType = (typeof TOGGLEABLE_MEDIA_TYPES)[number];
const isToggleableMediaType = (mt: MediaType): mt is ToggleableMediaType => (TOGGLEABLE_MEDIA_TYPES as readonly MediaType[]).includes(mt);


function ListsDisplaySettingsPage() {
    const fieldId = useId();
    const { currentUser, refreshCurrentUser } = useAuth();
    const listSettingsMutation = useListSettingsMutation({ noErrorToast: true });

    const form = useForm<ListSettings>({
        resolver: zodResolver(mediaListSettingsSchema),
        values: {
            gridListView: currentUser!.gridListView,
            ratingSystem: currentUser!.ratingSystem,
            searchSelector: currentUser!.searchSelector,
            hideAggregateRatings: currentUser!.hideAggregateRatings,
            autoMoveCompletedTvToOnHold: currentUser!.autoMoveCompletedTvToOnHold,
            [MediaType.ANIME]: resolveMediaTypeActive(currentUser!.settings, MediaType.ANIME),
            [MediaType.GAMES]: resolveMediaTypeActive(currentUser!.settings, MediaType.GAMES),
            [MediaType.BOOKS]: resolveMediaTypeActive(currentUser!.settings, MediaType.BOOKS),
            [MediaType.MANGA]: resolveMediaTypeActive(currentUser!.settings, MediaType.MANGA),
            releaseNotificationsEnabled: Object.fromEntries(ALL_MEDIA_TYPES.map((mt) => [
                mt, currentUser!.settings.find((s) => s.mediaType === mt)?.releaseNotificationsEnabled ?? true,
            ])) as Record<MediaType, boolean>,
        },
    });

    const [isAnimeActive, isGamesActive, isBooksActive, isMangaActive] = useWatch({
        control: form.control,
        name: [MediaType.ANIME, MediaType.GAMES, MediaType.BOOKS, MediaType.MANGA],
    });

    const activeStateByType: Record<MediaType, boolean> = {
        [MediaType.SERIES]: true,
        [MediaType.MOVIES]: true,
        [MediaType.ANIME]: isAnimeActive,
        [MediaType.GAMES]: isGamesActive,
        [MediaType.BOOKS]: isBooksActive,
        [MediaType.MANGA]: isMangaActive,
    };

    const searchSelectorItems = SEARCH_PROVIDERS.map(({ value, label, mediaType }) => {
        const disabled = Boolean(mediaType && !activeStateByType[mediaType]);

        return {
            value,
            disabled,
            label: disabled
                ? <><TriangleAlert className="text-warning"/> {label}</>
                : label,
        };
    });

    const handleActiveToggle = (onChange: (checked: boolean) => void, checked: boolean, mediaType: MediaType) => {
        onChange(checked);
        const provider = SEARCH_PROVIDERS.find((item) => item.mediaType === mediaType)?.value;

        if (!checked && provider && form.getValues("searchSelector") === provider) {
            form.setValue("searchSelector", ApiProviderType.TMDB, { shouldDirty: true });
        }
    };

    const onSubmit = (submittedData: ListSettings) => {
        listSettingsMutation.mutate({ data: submittedData }, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: async () => {
                await refreshCurrentUser();
                form.reset(submittedData);
            },
        });
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex w-full max-w-3xl flex-col gap-6">
                <FieldSet disabled={listSettingsMutation.isPending} className="gap-7">
                    <section className="space-y-4">
                        <SectionHeader
                            title="Media Lists & Release Alerts"
                            description="Disabled media are hidden from your profile, stats, feeds, and achievements.
                            Your data are always available if you re-enable the media.
                            Turn off alerts for a type to silence its release notifications while keeping per-title settings."
                        />

                        <div className="overflow-hidden rounded-xl border bg-card">
                            <div className={cn(MATRIX_GRID_CLASS, "border-b bg-muted/30 py-2.5 text-[11px] font-semibold uppercase " +
                                "tracking-wider text-muted-foreground")}
                            >
                                <span>Media type</span>
                                <span className="text-center">Active</span>
                                <span className="text-center">Notifications</span>
                            </div>

                            <div className="divide-y">
                                {ALL_MEDIA_TYPES.map((mt) => {
                                    const hasAlerts = NOTIFICATION_TYPES.has(mt);
                                    const isTypeActive = activeStateByType[mt];

                                    return (
                                        <div key={mt} className={cn(MATRIX_GRID_CLASS, "py-3")}>
                                            <div className={cn("flex items-center gap-2.5 text-sm font-medium capitalize",
                                                !isTypeActive && "text-muted-foreground")}
                                            >
                                                <MainThemeIcon type={mt} size={16}/>
                                                <span>{mt}</span>
                                            </div>

                                            <div className="flex justify-center">
                                                {isToggleableMediaType(mt) ?
                                                    <Controller
                                                        name={mt}
                                                        control={form.control}
                                                        render={({ field, fieldState }) => (
                                                            <Switch
                                                                checked={field.value}
                                                                id={`${fieldId}-active-${mt}`}
                                                                aria-label={`Enable ${mt} list`}
                                                                aria-invalid={fieldState.invalid}
                                                                disabled={listSettingsMutation.isPending}
                                                                onCheckedChange={(checked) => handleActiveToggle(field.onChange, checked, mt)}
                                                            />
                                                        )}
                                                    />
                                                    :
                                                    <Badge variant="secondary">
                                                        Always on
                                                    </Badge>
                                                }
                                            </div>

                                            <div className="flex justify-center">
                                                {hasAlerts ?
                                                    <Controller
                                                        control={form.control}
                                                        name={`releaseNotificationsEnabled.${mt}`}
                                                        render={({ field, fieldState }) => (
                                                            <Switch
                                                                id={`${fieldId}-alerts-${mt}`}
                                                                onCheckedChange={field.onChange}
                                                                aria-invalid={fieldState.invalid}
                                                                checked={field.value && isTypeActive}
                                                                aria-label={`Release alerts for ${mt}`}
                                                                disabled={listSettingsMutation.isPending || !isTypeActive}
                                                            />
                                                        )}
                                                    />
                                                    :
                                                    <span className="text-xs text-muted-foreground" aria-label="Not applicable">
                                                        {DEFAULT_DASH_FALLBACK}
                                                    </span>
                                                }
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </section>

                    <Separator/>

                    <section className="space-y-6">
                        <SectionHeader
                            title="Display & Ratings"
                            description="Customize how ratings, lists, and navbar search behave across MyLists."
                        />

                        <Controller
                            name="ratingSystem"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                    <FieldSet>
                                        <FieldLegend id={`${fieldId}-rating-system`} variant="label">
                                            Rating System
                                        </FieldLegend>
                                        <RadioGroup
                                            value={field.value}
                                            onValueChange={field.onChange}
                                            aria-invalid={fieldState.invalid}
                                            className="grid gap-3 sm:grid-cols-2"
                                            disabled={listSettingsMutation.isPending}
                                            aria-labelledby={`${fieldId}-rating-system`}
                                        >
                                            <RadioOptionCard
                                                value={RatingSystemType.SCORE}
                                                id={`${fieldId}-rating-score`}
                                                disabled={listSettingsMutation.isPending}
                                                description="Numerical rating from 0 to 10 in 0.5 increments."
                                                label={
                                                    <>
                                                        <span>Score</span>
                                                        <Badge variant="outline" className="tabular-nums">8.5 / 10</Badge>
                                                    </>
                                                }
                                            />

                                            <RadioOptionCard
                                                value={RatingSystemType.FEELING}
                                                id={`${fieldId}-rating-feeling`}
                                                disabled={listSettingsMutation.isPending}
                                                description="Emoticon-based rating with 6 different levels."
                                                label={
                                                    <>
                                                        <span>Feeling</span>
                                                        <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                                                            {FEELING_PREVIEW_ITEMS.map((item) =>
                                                                <span key={item.label}>
                                                                    {item.value}
                                                                </span>
                                                            )}
                                                        </span>
                                                    </>
                                                }
                                            />
                                        </RadioGroup>
                                    </FieldSet>
                                    <FieldError errors={[fieldState.error]}/>
                                </Field>
                            )}
                        />

                        <div className="grid gap-5 sm:grid-cols-2">
                            <Controller
                                name="gridListView"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                        <FieldTitle id={`${fieldId}-view-mode`}>
                                            Default List View Mode
                                        </FieldTitle>
                                        <ToggleGroup
                                            spacing={0}
                                            variant="brand"
                                            disabled={listSettingsMutation.isPending}
                                            aria-labelledby={`${fieldId}-view-mode`}
                                            value={[field.value ? "grid" : "table"]}
                                            onValueChange={(values) => {
                                                if (!values.length) return;
                                                field.onChange(values[0] === "grid");
                                            }}
                                        >
                                            <ToggleGroupItem value="grid">
                                                <LayoutGrid data-icon="inline-start"/> Grid
                                            </ToggleGroupItem>
                                            <ToggleGroupItem value="table">
                                                <List data-icon="inline-start"/> Table
                                            </ToggleGroupItem>
                                        </ToggleGroup>
                                        <FieldDescription>
                                            Choose whether your media lists open as cover grids or compact tables.
                                        </FieldDescription>
                                        <FieldError errors={[fieldState.error]}/>
                                    </Field>
                                )}
                            />

                            <Controller
                                name="searchSelector"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                        <FieldLabel htmlFor={`${fieldId}-search-selector`}>
                                            Navbar Search Selector
                                        </FieldLabel>
                                        <Select
                                            value={field.value}
                                            items={searchSelectorItems}
                                            disabled={listSettingsMutation.isPending}
                                            onValueChange={(value) => {
                                                if (value !== null) field.onChange(value);
                                            }}
                                        >
                                            <SelectTrigger id={`${fieldId}-search-selector`} className="w-full" aria-invalid={fieldState.invalid}>
                                                <SelectValue placeholder="Select a search selector"/>
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    {searchSelectorItems.map((item) => (
                                                        <SelectItem
                                                            key={item.value}
                                                            value={item.value}
                                                            disabled={item.disabled}
                                                        >
                                                            {item.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                        <FieldDescription>
                                            Games, Books, and Manga require their list to be active above.
                                        </FieldDescription>
                                        <FieldError errors={[fieldState.error]}/>
                                    </Field>
                                )}
                            />
                        </div>

                        <div className="divide-y border-t">
                            <FormSwitchField
                                className="py-4"
                                control={form.control}
                                name="hideAggregateRatings"
                                disabled={listSettingsMutation.isPending}
                                label="Hide external and community ratings"
                                description="Hide external ratings (TMDB, IGDB etc.) and MyLists community ratings. Hover to reveal, or tap on mobile to toggle."
                            />

                            <FormSwitchField
                                className="pt-4"
                                control={form.control}
                                name="autoMoveCompletedTvToOnHold"
                                disabled={listSettingsMutation.isPending}
                                label="Move completed shows to On Hold"
                                description="When a new season is detected for a completed series or anime, automatically change its status to On Hold."
                            />
                        </div>
                    </section>
                </FieldSet>

                <FormError/>

                <SettingsUnsavedBar
                    isDirty={form.formState.isDirty}
                    onDiscard={() => form.reset()}
                    isPending={listSettingsMutation.isPending}
                />
            </form>
        </FormProvider>
    );
}
