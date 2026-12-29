import {useId, useState} from "react";
import {orpc} from "@/client/rpc/client";
import {MediaType} from "@/shared/utils/enums";
import {zodResolver} from "@hookform/resolvers/zod";
import {Button} from "@/client/components/ui/button";
import {useDebounce} from "@/client/hooks/use-debounce";
import {skipToken, useQuery} from "@tanstack/react-query";
import {capitalize} from "@/shared/utils/formatting/text";
import {handleServerFormErrors} from "@/client/utils/forms";
import {FormError} from "@/client/components/forms/FormError";
import {Controller, FormProvider, useForm} from "react-hook-form";
import {SearchSelect} from "@/client/components/general/SearchSelect";
import {FormSubmitButton} from "@/client/components/forms/FormSubmitButton";
import {createMediaSelectItems} from "@/client/components/general/media-type-options";
import {useAddMonthlyActivityMutation} from "@/client/rpc/mutations/activity.mutations";
import {getDefaultActivityDate, toActivityStoredValue} from "@/shared/utils/media/activity";
import {MonthlyActivityFormFields} from "@/client/components/activity/MonthlyActivityFormFields";
import {type AddMonthlyActivity, addMonthlyActivitySchema} from "@/shared/schemas/activity.schema";
import {Field, FieldError, FieldGroup, FieldLabel, FieldSet, FieldTitle} from "@/client/components/ui/field";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/client/components/ui/select";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from "@/client/components/ui/dialog";


interface MonthlyActivityAddDialogProps {
    year: number;
    open: boolean;
    month?: number;
    mediaTypes: MediaType[];
    onOpenChange: (open: boolean) => void;
}


export const MonthlyActivityAddDialog = ({ open, year, month, mediaTypes, onOpenChange }: MonthlyActivityAddDialogProps) => {
    const fieldId = useId();
    const [search, setSearch] = useState("");
    const debouncedSearch = useDebounce(search, 400);
    const mediaTypeItems = createMediaSelectItems(mediaTypes);
    const addMutation = useAddMonthlyActivityMutation({ noErrorToast: true });
    const [selectedMedia, setSelectedMedia] = useState<{ id: number; name: string; imageCover: string } | null>(null);

    const form = useForm({
        resolver: zodResolver(addMonthlyActivitySchema),
        defaultValues: {
            mediaId: 0,
            hidden: false,
            redoGained: 0,
            progressGained: 1,
            hadCompletion: false,
            mediaType: mediaTypes[0] ?? MediaType.SERIES,
            lastActivityAt: month ? getDefaultActivityDate(year, month) : "",
        },
    });

    const selectedType = form.watch("mediaType");
    const { data: searchResults = [], isFetching, error } = useQuery(orpc.activity.searchUserMedia.queryOptions({
        input: debouncedSearch.trim().length >= 2 ? { mediaType: selectedType, query: debouncedSearch } : skipToken,
    }));


    const handleTypeChange = (value: MediaType | null) => {
        if (value === null) return;

        setSearch("");
        setSelectedMedia(null);
        form.clearErrors("mediaId");
        form.setValue("mediaId", 0, { shouldDirty: true });
        form.setValue("mediaType", value, { shouldDirty: true, shouldValidate: true });
    };

    const handleSelectedMedia = (item: typeof searchResults[number]) => {
        setSelectedMedia({
            id: item.mediaId,
            name: item.mediaName,
            imageCover: item.customCover ?? item.mediaCover,
        });

        form.setValue("mediaId", item.mediaId, { shouldDirty: true, shouldValidate: true });
    };

    const handleSubmit = (values: AddMonthlyActivity) => {
        addMutation.mutate({
            ...values,
            lastActivityAt: `${values.lastActivityAt}T12:00:00.000Z`,
            progressGained: toActivityStoredValue(values.mediaType, values.progressGained),
        }, {
            onError: (error) => {
                handleServerFormErrors(form, error);
            },
            onSuccess: () => {
                onOpenChange(false);
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="w-[min(620px,calc(100vw-2rem))]">
                <DialogHeader>
                    <DialogTitle>Add monthly activity</DialogTitle>
                    <DialogDescription>
                        {month
                            ? "Add or correct this media's summary for the selected month."
                            : `Choose an activity date in ${year} to select the month.`
                        }
                    </DialogDescription>
                </DialogHeader>

                <FormProvider {...form}>
                    <form onSubmit={form.handleSubmit(handleSubmit)} className="mt-2 flex flex-col gap-6">
                        <FieldSet disabled={addMutation.isPending}>
                            <FieldGroup>
                                <Controller
                                    name="mediaType"
                                    control={form.control}
                                    render={({ field, fieldState }) =>
                                        <Field className="w-36" data-invalid={fieldState.invalid} data-disabled={addMutation.isPending}>
                                            <FieldLabel htmlFor={`${fieldId}-media-type`}>
                                                Media Type
                                            </FieldLabel>
                                            <Select items={mediaTypeItems} value={field.value} onValueChange={handleTypeChange}>
                                                <SelectTrigger id={`${fieldId}-media-type`} className="w-36 capitalize">
                                                    <SelectValue/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectGroup>
                                                        {mediaTypeItems.map((item) =>
                                                            <SelectItem key={item.value} value={item.value} className="capitalize">
                                                                {item.label}
                                                            </SelectItem>
                                                        )}
                                                    </SelectGroup>
                                                </SelectContent>
                                            </Select>
                                            <FieldError errors={[fieldState.error]}/>
                                        </Field>
                                    }
                                />
                                <Controller
                                    name="mediaId"
                                    control={form.control}
                                    render={({ fieldState }) =>
                                        <Field data-invalid={fieldState.invalid} data-disabled={addMutation.isPending}>
                                            <FieldTitle id={`${fieldId}-media-label`}>
                                                Media
                                            </FieldTitle>
                                            <div aria-labelledby={`${fieldId}-media-label`}>
                                                {selectedMedia ?
                                                    <div className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
                                                        <div className="flex min-w-0 items-center gap-3">
                                                            <img
                                                                alt="media-cover"
                                                                src={selectedMedia.imageCover}
                                                                className="h-16 w-11 shrink-0 rounded-sm object-cover"
                                                            />
                                                            <div className="min-w-0 max-w-50">
                                                                <div className="truncate font-medium line-clamp-1">
                                                                    {selectedMedia.name}
                                                                </div>
                                                                <div className="text-xs text-muted-foreground capitalize">
                                                                    {selectedType}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            onClick={() => {
                                                                setSelectedMedia(null);
                                                                form.clearErrors("mediaId");
                                                                form.setValue("mediaId", 0, { shouldDirty: true });
                                                            }}
                                                        >
                                                            Change
                                                        </Button>
                                                    </div>
                                                    :
                                                    <SearchSelect
                                                        error={error}
                                                        search={search}
                                                        items={searchResults}
                                                        onSearchChange={setSearch}
                                                        id={`${fieldId}-media-search`}
                                                        onSelect={handleSelectedMedia}
                                                        disabled={addMutation.isPending}
                                                        aria-invalid={fieldState.invalid}
                                                        getItemLabel={item => item.mediaName}
                                                        getItemKey={item => String(item.mediaId)}
                                                        aria-labelledby={`${fieldId}-media-label`}
                                                        isPending={isFetching || search !== debouncedSearch}
                                                        emptyMessage="No matching media found in your list."
                                                        placeholder={`Search your ${capitalize(selectedType)} list...`}
                                                        renderItem={item =>
                                                            <>
                                                                <img
                                                                    alt=""
                                                                    src={item.customCover ?? item.mediaCover}
                                                                    className="h-16 w-11 shrink-0 rounded-sm object-cover"
                                                                />
                                                                <div className="min-w-0">
                                                                    <div className="line-clamp-2 font-medium">
                                                                        {item.mediaName}
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground">
                                                                        In your {capitalize(selectedType)} list
                                                                    </div>
                                                                </div>
                                                            </>
                                                        }
                                                    />
                                                }
                                            </div>
                                            <FieldError errors={[fieldState.error]}/>
                                        </Field>
                                    }
                                />

                                <MonthlyActivityFormFields
                                    restrictToYear={year}
                                    mediaType={selectedType}
                                />
                            </FieldGroup>
                        </FieldSet>
                        <FormError/>
                        <DialogFooter>
                            <FormSubmitButton isLoading={addMutation.isPending}>
                                Add Monthly Activity
                            </FormSubmitButton>
                        </DialogFooter>
                    </form>
                </FormProvider>
            </DialogContent>
        </Dialog>
    );
};
