import React, {useId, useState} from "react";
import {convertToCsv} from "@/lib/utils/csv";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {Download, TriangleAlert} from "lucide-react";
import {saveAsFile} from "@/lib/client/file-download";
import {toast} from "@/lib/client/components/ui/toast";
import {createFileRoute} from "@tanstack/react-router";
import {Switch} from "@/lib/client/components/ui/switch";
import {handleServerFormErrors} from "@/lib/client/forms";
import {Separator} from "@/lib/client/components/ui/separator";
import {FormError} from "@/lib/client/components/forms/FormError";
import {ListSettings, mediaListSettingsSchema} from "@/lib/schemas";
import {InfoPopover} from "@/lib/client/components/general/InfoPopover";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {Controller, FormProvider, useForm, useWatch} from "react-hook-form";
import {ApiProviderType, MediaType, RatingSystemType} from "@/lib/utils/enums";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import {createMediaSelectItems} from "@/lib/client/components/general/media-type-options";
import {ALL_MEDIA_TYPES, RELEASE_NOTIFICATION_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {useDownloadListAsCSVMutation, useExportAllListsAsJsonMutation, useListSettingsMutation} from "@/lib/client/react-query/query-mutations/user.mutations";
import {Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";


export const Route = createFileRoute("/_main/_private/settings/_layout/content-lists")({
    component: MediaListFormPage,
});


const mediaTypeConfigs = [
    {
        label: "Anime",
        name: MediaType.ANIME,
    },
    {
        label: "Games",
        name: MediaType.GAMES,
        apiProvider: ApiProviderType.IGDB,
    },
    {
        label: "Books",
        name: MediaType.BOOKS,
        apiProvider: ApiProviderType.BOOKS,
    },
    {
        label: "Manga",
        name: MediaType.MANGA,
        apiProvider: ApiProviderType.MANGA,
    },
];


function MediaListFormPage() {
    const fieldId = useId();
    const { currentUser, refreshCurrentUser } = useAuth();
    const downloadListAsCSVMutation = useDownloadListAsCSVMutation();
    const exportAllListsAsJsonMutation = useExportAllListsAsJsonMutation();
    const listSettingsMutation = useListSettingsMutation({ noErrorToast: true });
    const [selectedListForExport, setSelectedListForExport] = useState<MediaType>(MediaType.SERIES);
    const form = useForm<ListSettings>({
        resolver: zodResolver(mediaListSettingsSchema),
        values: {
            gridListView: currentUser?.gridListView ?? true,
            hideAggregateRatings: currentUser?.hideAggregateRatings ?? false,
            ratingSystem: currentUser?.ratingSystem ?? RatingSystemType.SCORE,
            searchSelector: currentUser?.searchSelector ?? ApiProviderType.TMDB,
            autoMoveCompletedTvToOnHold: currentUser?.autoMoveCompletedTvToOnHold ?? true,
            [MediaType.ANIME]: resolveMediaTypeActive(currentUser?.settings, MediaType.ANIME),
            [MediaType.GAMES]: resolveMediaTypeActive(currentUser?.settings, MediaType.GAMES),
            [MediaType.BOOKS]: resolveMediaTypeActive(currentUser?.settings, MediaType.BOOKS),
            [MediaType.MANGA]: resolveMediaTypeActive(currentUser?.settings, MediaType.MANGA),
            releaseNotificationsEnabled: Object.fromEntries(ALL_MEDIA_TYPES.map(mt => [
                mt, currentUser?.settings.find(s => s.mediaType === mt)?.releaseNotificationsEnabled ?? true,
            ])) as Record<MediaType, boolean>,
        }
    });

    const isGamesActive = useWatch({ control: form.control, name: MediaType.GAMES });
    const isBooksActive = useWatch({ control: form.control, name: MediaType.BOOKS });
    const isMangaActive = useWatch({ control: form.control, name: MediaType.MANGA });

    const viewModeItems = [
        { label: "Grid", value: "grid" },
        { label: "Table", value: "table" },
    ];

    const ratingSystemItems = [
        { label: "Score (numeric)", value: RatingSystemType.SCORE },
        { label: "Feeling (emoticons)", value: RatingSystemType.FEELING },
    ];

    const searchSelectorItems = [
        { label: "Media", value: ApiProviderType.TMDB },
        {
            label: <>{!isBooksActive && <TriangleAlert className="text-warning"/>} Books</>,
            value: ApiProviderType.BOOKS,
        },
        {
            label: <>{!isGamesActive && <TriangleAlert className="text-warning"/>} Games</>,
            value: ApiProviderType.IGDB,
        },
        {
            label: <>{!isMangaActive && <TriangleAlert className="text-warning"/>} Manga</>,
            value: ApiProviderType.MANGA,
        },
        { label: "Users", value: ApiProviderType.USERS },
    ];

    const handleCheckedChange = (field: any, checked: boolean, apiProvider?: ApiProviderType) => {
        field.onChange(checked);
        if (!checked && apiProvider && form.getValues("searchSelector") === apiProvider) {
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
            }
        });
    };

    const handleDownloadJson = (ev: React.MouseEvent<HTMLButtonElement>) => {
        ev.preventDefault();

        exportAllListsAsJsonMutation.mutate({}, {
            onSuccess: (data) => {
                if (!data) return;

                if (data.items.length === 0) {
                    toast.add({ title: "You don't have any entries to export yet.", type: "info" });
                    return;
                }

                try {
                    saveAsFile(JSON.stringify(data, null, 2), "mylists-export.json", "application/json");
                }
                catch {
                    toast.add({ title: "An error occurred while formatting the JSON backup.", type: "error", priority: "high" });
                }
            },
        });
    };

    const handleDownloadCSV = async (ev: React.MouseEvent<HTMLButtonElement>) => {
        ev.preventDefault();

        downloadListAsCSVMutation.mutate({ data: { selectedList: selectedListForExport } }, {
            onSuccess: (data) => {
                if (!data) return;

                try {
                    const formattedData = convertToCsv(data);
                    saveAsFile(formattedData, `mylists-${selectedListForExport}.csv`, "text/csv");
                }
                catch {
                    toast.add({ title: "An error occurred while formatting the CSV.", type: "error", priority: "high" });
                }
            }
        });
    };

    const mediaTypesForExport = createMediaSelectItems(ALL_MEDIA_TYPES);

    return (
        <div className="space-y-6">
            <FormProvider {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="flex w-full max-w-3xl flex-col gap-8">
                    <FieldSet disabled={listSettingsMutation.isPending}>
                        <FieldGroup className="grid gap-6 md:grid-cols-2">
                            <FieldSet className="md:col-span-2">
                                <FieldLegend variant="label">Active Content</FieldLegend>
                                <FieldDescription>
                                    Disabled media are hidden from your profile, stats, feeds, activity, achievements, etc.
                                    Your data are kept and returns if you re-enable it.
                                </FieldDescription>
                                <FieldGroup data-slot="checkbox-group" className="grid gap-2! sm:grid-cols-2">
                                    {mediaTypeConfigs.map((config) => (
                                        <Controller
                                            key={config.name}
                                            name={config.name}
                                            control={form.control}
                                            render={({ field, fieldState }) => (
                                                <Field
                                                    orientation="horizontal"
                                                    data-invalid={fieldState.invalid}
                                                    data-disabled={listSettingsMutation.isPending}
                                                    className="justify-between rounded-lg border p-2"
                                                >
                                                    <FieldLabel htmlFor={`${fieldId}-${config.name}`} className="font-normal">
                                                        <MainThemeIcon
                                                            size={15}
                                                            type={config.name}
                                                        />
                                                        {config.label} List
                                                    </FieldLabel>
                                                    <Switch
                                                        id={`${fieldId}-${config.name}`}
                                                        checked={field.value}
                                                        aria-invalid={fieldState.invalid}
                                                        onCheckedChange={(checked) => handleCheckedChange(field, checked, config.apiProvider)}
                                                    />
                                                </Field>
                                            )}
                                        />
                                    ))}
                                </FieldGroup>
                            </FieldSet>

                            <FieldSet className="md:col-span-2">
                                <FieldLegend variant="label">
                                    Release Notifications
                                </FieldLegend>
                                <FieldDescription>
                                    Choose which media types can send episode/release notifications.
                                    Turn off every type to silence all release notifications.
                                    Your per-title preferences are kept.
                                </FieldDescription>
                                <FieldGroup className="grid gap-2! sm:grid-cols-2">
                                    {RELEASE_NOTIFICATION_MEDIA_TYPES.map(mt =>
                                        <Controller
                                            key={mt}
                                            control={form.control}
                                            name={`releaseNotificationsEnabled.${mt}`}
                                            render={({ field, fieldState }) =>
                                                <Field
                                                    orientation="horizontal"
                                                    data-invalid={fieldState.invalid}
                                                    className="justify-between rounded-lg border p-2"
                                                >
                                                    <FieldLabel htmlFor={`${fieldId}-release-notifications-${mt}`} className="capitalize">
                                                        <MainThemeIcon type={mt} size={15}/>
                                                        {mt}
                                                    </FieldLabel>
                                                    <Switch
                                                        checked={field.value}
                                                        onCheckedChange={field.onChange}
                                                        aria-invalid={fieldState.invalid}
                                                        id={`${fieldId}-release-notifications-${mt}`}
                                                    />
                                                </Field>
                                            }
                                        />
                                    )}
                                </FieldGroup>
                            </FieldSet>
                            <FieldSet className="md:col-span-2">
                                <FieldLegend variant="label">
                                    Automatic List Updates
                                </FieldLegend>
                                <Controller
                                    control={form.control}
                                    name="autoMoveCompletedTvToOnHold"
                                    render={({ field, fieldState }) => (
                                        <Field
                                            orientation="horizontal"
                                            data-invalid={fieldState.invalid}
                                            data-disabled={listSettingsMutation.isPending}
                                            className="justify-between rounded-lg border p-2"
                                        >
                                            <div className="space-y-1">
                                                <FieldLabel htmlFor={`${fieldId}-auto-tv-on-hold`} className="font-normal">
                                                    Move completed shows to On Hold
                                                </FieldLabel>
                                                <FieldDescription>
                                                    When a new season is detected for a completed series or anime,
                                                    automatically change its status to On Hold.
                                                </FieldDescription>
                                            </div>
                                            <Switch
                                                id={`${fieldId}-auto-tv-on-hold`}
                                                checked={field.value}
                                                aria-invalid={fieldState.invalid}
                                                onCheckedChange={field.onChange}
                                            />
                                        </Field>
                                    )}
                                />
                            </FieldSet>
                            <Controller
                                name="searchSelector"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                        <div className="flex items-center gap-1.5">
                                            <FieldLabel htmlFor={`${fieldId}-search-selector`}>
                                                Navbar Search Selector
                                            </FieldLabel>
                                            <SearchPopover/>
                                        </div>
                                        <Select
                                            value={field.value}
                                            items={searchSelectorItems}
                                            onValueChange={(value) => {
                                                if (value !== null) field.onChange(value);
                                            }}
                                        >
                                            <SelectTrigger id={`${fieldId}-search-selector`} className="w-full" aria-invalid={fieldState.invalid}>
                                                <SelectValue placeholder="Select a search selector"/>
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    {searchSelectorItems.map((item) =>
                                                        <SelectItem
                                                            key={item.value}
                                                            value={item.value}
                                                            disabled={
                                                                (item.value === ApiProviderType.BOOKS && !isBooksActive) ||
                                                                (item.value === ApiProviderType.IGDB && !isGamesActive) ||
                                                                (item.value === ApiProviderType.MANGA && !isMangaActive)
                                                            }
                                                        >
                                                            {item.label}
                                                        </SelectItem>
                                                    )}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                        <FieldError errors={[fieldState.error]}/>
                                    </Field>
                                )}
                            />
                            <Controller
                                name="ratingSystem"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                        <div className="flex items-center gap-1.5">
                                            <FieldLabel htmlFor={`${fieldId}-rating-system`}>
                                                Rating System
                                            </FieldLabel>
                                            <RatingSystemPopover/>
                                        </div>
                                        <Select
                                            value={field.value}
                                            items={ratingSystemItems}
                                            onValueChange={(value) => {
                                                if (value !== null) field.onChange(value);
                                            }}
                                        >
                                            <SelectTrigger
                                                id={`${fieldId}-rating-system`}
                                                className="w-full" aria-invalid={fieldState.invalid}
                                            >
                                                <SelectValue placeholder="Select a rating system"/>
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    {ratingSystemItems.map((item) =>
                                                        <SelectItem key={item.value} value={item.value}>
                                                            {item.label}
                                                        </SelectItem>
                                                    )}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                        <FieldError errors={[fieldState.error]}/>
                                    </Field>
                                )}
                            />
                            <Controller
                                control={form.control}
                                name="hideAggregateRatings"
                                render={({ field, fieldState }) => (
                                    <Field
                                        orientation="horizontal"
                                        data-invalid={fieldState.invalid}
                                        data-disabled={listSettingsMutation.isPending}
                                        className="justify-between rounded-lg border p-2 md:col-span-2"
                                    >
                                        <FieldContent>
                                            <FieldLabel htmlFor={`${fieldId}-hide-ratings`}>
                                                Hide external and community ratings
                                            </FieldLabel>
                                            <FieldDescription id={`${fieldId}-hide-ratings-desc`}>
                                                Hide external ratings (TMDB, IGDB etc.) and the MyLists community ratings.
                                                Hover to reveal, or tap on mobile to show and tap again to hide.
                                            </FieldDescription>
                                        </FieldContent>
                                        <Switch
                                            ref={field.ref}
                                            name={field.name}
                                            onBlur={field.onBlur}
                                            checked={field.value}
                                            id={`${fieldId}-hide-ratings`}
                                            onCheckedChange={field.onChange}
                                            aria-invalid={fieldState.invalid}
                                            disabled={listSettingsMutation.isPending}
                                            aria-describedby={`${fieldId}-hide-ratings-desc`}
                                        />
                                    </Field>
                                )}
                            />
                            <Controller
                                name="gridListView"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid} data-disabled={listSettingsMutation.isPending}>
                                        <FieldLabel htmlFor={`${fieldId}-grid-list-view`}>
                                            Default List View Mode
                                        </FieldLabel>
                                        <Select
                                            items={viewModeItems}
                                            value={field.value ? "grid" : "table"}
                                            onValueChange={(value) => {
                                                if (value !== null) field.onChange(value === "grid");
                                            }}
                                        >
                                            <SelectTrigger id={`${fieldId}-grid-list-view`} className="w-full" aria-invalid={fieldState.invalid}>
                                                <SelectValue placeholder="Select a view mode"/>
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectGroup>
                                                    {viewModeItems.map((item) =>
                                                        <SelectItem key={item.value} value={item.value}>
                                                            {item.label}
                                                        </SelectItem>
                                                    )}
                                                </SelectGroup>
                                            </SelectContent>
                                        </Select>
                                        <FieldError errors={[fieldState.error]}/>
                                    </Field>
                                )}
                            />
                        </FieldGroup>
                    </FieldSet>
                    <FormError/>
                    <FormSubmitButton className="self-end" disabled={!form.formState.isDirty} isLoading={listSettingsMutation.isPending}>
                        Update Settings
                    </FormSubmitButton>
                </form>
            </FormProvider>
            <Separator/>
            <div className="w-full max-w-3xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div className="text-base font-medium">
                            Export All Lists (JSON)
                        </div>
                        <div className="text-xs font-normal text-muted-foreground">
                            Download a full MyLists backup of all your lists. Can be re-imported directly in Settings &gt; Imports.
                        </div>
                    </div>
                    <LoadingButton
                        variant="outline"
                        onClick={handleDownloadJson}
                        icon={<Download className="size-4"/>}
                        isLoading={exportAllListsAsJsonMutation.isPending}
                    >
                        Download JSON
                    </LoadingButton>
                </div>
                {exportAllListsAsJsonMutation.isError &&
                    <InlineErrorContainer onDismiss={exportAllListsAsJsonMutation.reset}>
                        Failed to export your lists. Please try again later.
                        If the error persists, contact me.
                    </InlineErrorContainer>
                }

                <div className="space-y-4">
                    <div className="text-base font-medium mb-3">
                        Export Single List (CSV)
                        <div className="text-xs font-normal text-muted-foreground">
                            Export a single list as a CSV file for spreadsheets (Excel, Google Sheets).
                        </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="grow">
                            <Select
                                items={mediaTypesForExport}
                                value={selectedListForExport}
                                onValueChange={(value) => {
                                    if (value !== null) setSelectedListForExport(value as MediaType);
                                }}
                            >
                                <SelectTrigger id="list-export-select" className="w-50 max-sm:max-w-full">
                                    <SelectValue/>
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectGroup>
                                        {mediaTypesForExport.map((item) => (
                                            <SelectItem key={item.value} value={item.value}>
                                                {item.label}
                                            </SelectItem>
                                        ))}
                                    </SelectGroup>
                                </SelectContent>
                            </Select>
                        </div>
                        <LoadingButton
                            variant="outline"
                            onClick={handleDownloadCSV}
                            disabled={!selectedListForExport}
                            icon={<Download className="size-4"/>}
                            isLoading={downloadListAsCSVMutation.isPending}
                        >
                            Download CSV
                        </LoadingButton>
                    </div>
                    {downloadListAsCSVMutation.isError &&
                        <InlineErrorContainer onDismiss={downloadListAsCSVMutation.reset}>
                            Failed to export your list. Please try again later.
                            If the error persists, contact me.
                        </InlineErrorContainer>
                    }
                </div>
            </div>
        </div>
    );
}


const SearchPopover = () => {
    return (
        <InfoPopover
            label="Navbar search selector information"
            description="Select your preferred navbar search selector."
        >
            <ul className="text-sm list-disc space-y-3 pl-4">
                <li>
                    <span className="font-semibold">Media (default):</span>
                    {" "}Corresponds to Series, Anime and Movies.
                </li>
                <li>
                    <span className="font-semibold">Games/Books/Manga:</span>
                    {" "}Corresponds to their respective type. Requires the corresponding list
                    to be activated.
                </li>
            </ul>
        </InfoPopover>
    );
}


const RatingSystemPopover = () => {
    return (
        <InfoPopover
            label="Rating system information"
            description="Switch between two rating systems to rate your media."
        >
            <ul className="text-sm list-disc space-y-3 pl-4">
                <li>
                    <span className="font-semibold">Score (default):</span>
                    {" "}Numerical rating from 0 to 10 in 0.5 increments (21 levels).
                </li>
                <li>
                    <span className="font-semibold">Feeling:</span>
                    {" "}Emoticon-based rating with 6 different levels.
                </li>
            </ul>
        </InfoPopover>
    );
};
