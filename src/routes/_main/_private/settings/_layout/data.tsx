import {useId, useState} from "react";
import {Download} from "lucide-react";
import {MediaType} from "@/lib/utils/enums";
import {convertToCsv} from "@/lib/utils/csv";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {zodResolver} from "@hookform/resolvers/zod";
import {saveAsFile} from "@/lib/client/file-download";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {handleServerFormErrors} from "@/lib/client/forms";
import {createFileRoute, Link} from "@tanstack/react-router";
import {Separator} from "@/lib/client/components/ui/separator";
import {FormError} from "@/lib/client/components/forms/FormError";
import {Controller, FormProvider, useForm} from "react-hook-form";
import {ButtonGroup} from "@/lib/client/components/ui/button-group";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {FormTextField} from "@/lib/client/components/forms/FormTextField";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";
import {shiftDateInputValue, toDateInputValue} from "@/lib/utils/formatting/date";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import {createMediaSelectItems} from "@/lib/client/components/general/media-type-options";
import {BulkHideActivity, BulkHideActivityInput, bulkHideActivitySchema} from "@/lib/schemas";
import {Field, FieldError, FieldGroup, FieldLabel, FieldSet} from "@/lib/client/components/ui/field";
import {useBulkHideActivityMutation} from "@/lib/client/react-query/query-mutations/activity.mutations";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {useDownloadListAsCSVMutation, useExportAllListsAsJsonMutation} from "@/lib/client/react-query/query-mutations/user.mutations";


export const Route = createFileRoute("/_main/_private/settings/_layout/data")({
    component: ExportAndCleanupPage,
});


function ExportAndCleanupPage() {
    return (
        <div className="flex w-full max-w-3xl flex-col gap-7">
            <ExportDataSection/>
            <Separator/>
            <ActivityCleanupSection/>
        </div>
    );
}


function ExportDataSection() {
    const downloadListAsCSVMutation = useDownloadListAsCSVMutation();
    const exportAllListsAsJsonMutation = useExportAllListsAsJsonMutation();
    const [selectedListForExport, setSelectedListForExport] = useState<MediaType>(MediaType.SERIES);
    const mediaTypesForExport = createMediaSelectItems(ALL_MEDIA_TYPES);

    const handleDownloadJson = () => {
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

    const handleDownloadCSV = () => {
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
            },
        });
    };

    return (
        <section className="space-y-4">
            <SectionHeader
                title="Export Your Data"
                description="Download a full MyLists backup or export an individual list for spreadsheets."
            />

            <div className="divide-y rounded-xl border bg-card">
                <div className="space-y-3 px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground">
                                Full backup (JSON)
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Download all your lists in MyLists format, re-importable in{" "}
                                <Link to="/settings/imports" className="font-medium text-brand hover:underline underline-offset-4">
                                    Imports
                                </Link>.
                            </p>
                        </div>
                        <LoadingButton
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={handleDownloadJson}
                            icon={<Download data-icon="inline-start"/>}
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
                </div>

                <div className="space-y-3 px-4 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground">
                                Single list (CSV)
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Export one list for spreadsheets (Excel, Google Sheets).
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <Select
                                items={mediaTypesForExport}
                                value={selectedListForExport}
                                disabled={downloadListAsCSVMutation.isPending}
                                onValueChange={(value) => {
                                    if (value !== null) setSelectedListForExport(value as MediaType);
                                }}
                            >
                                <SelectTrigger size="sm" aria-label="List to export" className="w-32 text-xs">
                                    <SelectValue/>
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectGroup>
                                        {mediaTypesForExport.map((item) =>
                                            <SelectItem key={item.value} value={item.value}>
                                                {item.label}
                                            </SelectItem>
                                        )}
                                    </SelectGroup>
                                </SelectContent>
                            </Select>
                            <LoadingButton
                                size="sm"
                                type="button"
                                variant="outline"
                                onClick={handleDownloadCSV}
                                icon={<Download data-icon="inline-start"/>}
                                isLoading={downloadListAsCSVMutation.isPending}
                            >
                                Download CSV
                            </LoadingButton>
                        </div>
                    </div>
                    {downloadListAsCSVMutation.isError &&
                        <InlineErrorContainer onDismiss={downloadListAsCSVMutation.reset}>
                            Failed to export your list. Please try again later.
                            If the error persists, contact me.
                        </InlineErrorContainer>
                    }
                </div>
            </div>
        </section>
    );
}


function ActivityCleanupSection() {
    const fieldId = useId();
    const confirm = useConfirm();
    const { currentUser } = useAuth();
    const today = toDateInputValue(new Date());
    const bulkMutation = useBulkHideActivityMutation({ noErrorToast: true });
    const accountCreatedAt = toDateInputValue(currentUser!.createdAt);

    const availableMediaTypes = getActiveMediaTypes(currentUser!.settings);
    const mediaTypeItems = createMediaSelectItems(availableMediaTypes, { leading: "all", leadingLabel: "All Types" });

    const form = useForm<BulkHideActivityInput, unknown, BulkHideActivity>({
        resolver: zodResolver(bulkHideActivitySchema),
        defaultValues: {
            mediaType: "all",
            startDate: accountCreatedAt,
            endDate: shiftDateInputValue(accountCreatedAt, { days: 60, max: today }),
        },
    });

    const applyPreset = (days: number) => {
        form.setValue("startDate", accountCreatedAt, { shouldDirty: true });
        form.setValue("endDate", shiftDateInputValue(accountCreatedAt, { days, max: today }), { shouldDirty: true });
    };

    const handleSubmit = async (values: BulkHideActivity) => {
        if (!await confirm({
            confirmLabel: "Hide Activity",
            title: "Hide Matching Activity?",
            description: "This keeps the rows editable and reversible.",
        })) return;

        bulkMutation.mutate({
            data: {
                endDate: values.endDate,
                startDate: values.startDate,
                mediaType: values.mediaType,
            },
        }, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: (result) => {
                toast.add({
                    title: `Hidden ${result.count} Activit${result.count === 1 ? "y" : "ies"}`,
                    type: "success",
                });
            },
        });
    };

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
                <SectionHeader
                    title="Bulk Activity Cleanup"
                    description="Hide imported or older progress logs inside a date range. Rows stay editable and reversible."
                />

                <FieldSet disabled={bulkMutation.isPending}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                            Quick range from your account creation date:
                        </span>
                        <ButtonGroup aria-label="Quick cleanup ranges">
                            {[30, 60, 90].map((days) => (
                                <Button key={days} size="xs" type="button" variant="outline" onClick={() => applyPreset(days)}>
                                    {days} days
                                </Button>
                            ))}
                        </ButtonGroup>
                    </div>

                    <FieldGroup className="grid gap-4 sm:grid-cols-3">
                        <FormTextField
                            max={today}
                            type="date"
                            name="startDate"
                            label="Start date"
                            control={form.control}
                            id={`${fieldId}-start-date`}
                            disabled={bulkMutation.isPending}
                        />
                        <FormTextField
                            max={today}
                            type="date"
                            name="endDate"
                            label="End date"
                            control={form.control}
                            id={`${fieldId}-end-date`}
                            disabled={bulkMutation.isPending}
                        />
                        <Controller
                            name="mediaType"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid} data-disabled={bulkMutation.isPending}>
                                    <FieldLabel htmlFor={`${fieldId}-mt`}>
                                        Media type
                                    </FieldLabel>
                                    <Select
                                        items={mediaTypeItems}
                                        value={field.value ?? "all"}
                                        disabled={bulkMutation.isPending}
                                        onValueChange={(value) => {
                                            if (value !== null) field.onChange(value);
                                        }}
                                    >
                                        <SelectTrigger id={`${fieldId}-mt`} className="w-full capitalize" aria-invalid={fieldState.invalid}>
                                            <SelectValue/>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectGroup>
                                                {mediaTypeItems.map((item) => (
                                                    <SelectItem key={item.value} value={item.value} className="capitalize">
                                                        {item.label}
                                                    </SelectItem>
                                                ))}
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

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-muted-foreground">
                        Applies to all activities with a progress date inside the selected range.
                    </span>
                    <FormSubmitButton size="sm" variant="outline" isLoading={bulkMutation.isPending}>
                        Hide Matching Activity
                    </FormSubmitButton>
                </div>
            </form>
        </FormProvider>
    );
}
