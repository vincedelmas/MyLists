import {Layers3, Save} from "lucide-react";
import {type ReactNode, useId} from "react";
import {PrivacyType} from "@/lib/utils/enums";
import {zodResolver} from "@hookform/resolvers/zod";
import {Button} from "@/lib/client/components/ui/button";
import {handleServerFormErrors} from "@/lib/client/forms";
import {formatNumber} from "@/lib/utils/formatting/number";
import {Textarea} from "@/lib/client/components/ui/textarea";
import {FormError} from "@/lib/client/components/forms/FormError";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {useConfirmBlocker} from "@/lib/client/hooks/use-confirm-blocker";
import {FormTextField} from "@/lib/client/components/forms/FormTextField";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {Controller, FormProvider, useForm, useWatch} from "react-hook-form";
import {type CreateCollection, createCollectionSchema} from "@/lib/schemas/collections.schema";
import {FormSwitchField} from "@/lib/client/components/forms/FormSwitchField";
import {RadioGroup, RadioGroupItem} from "@/lib/client/components/ui/radio-group";
import {Card, CardContent, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {CollectionItemsEditor} from "@/lib/client/components/collections/CollectionItemsEditor";
import {Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";


const DEFAULT_COLLECTION_VALUES: CreateCollection = {
    title: "",
    items: [],
    ordered: false,
    description: "",
    privacy: PrivacyType.PRIVATE,
};


interface CollectionEditorProps<TResult = void> {
    title: string;
    eyebrow: ReactNode;
    description: string;
    submitLabel: string;
    onCancel: () => void;
    initialValues?: CreateCollection;
    onSubmit: (values: CreateCollection) => Promise<TResult>;
    onAfterSubmit?: (result: TResult) => Promise<void> | void;
}


export const CollectionEditor = <TResult = void>(props: CollectionEditorProps<TResult>) => {
    const { title, eyebrow, description, submitLabel, onSubmit, onAfterSubmit, onCancel, initialValues = DEFAULT_COLLECTION_VALUES } = props;

    const fieldId = useId();
    const form = useForm<CreateCollection>({
        defaultValues: initialValues,
        resolver: zodResolver(createCollectionSchema),
    });

    const { isDirty, isSubmitting } = form.formState;
    const items = useWatch({ control: form.control, name: "items" });

    useConfirmBlocker({
        cancelLabel: "Stay",
        confirmLabel: "Leave",
        variant: "destructive",
        when: isDirty && !isSubmitting,
        title: "Leave without saving?",
        description: "Your collection edits will be lost if you leave this page.",
    });

    const handleSubmit = async (payload: CreateCollection) => {
        let result: TResult;
        try {
            result = await onSubmit(payload);
        }
        catch (error) {
            handleServerFormErrors(form, error instanceof Error ? error : new Error(String(error)));
            return;
        }

        form.reset(payload);
        await onAfterSubmit?.(result);
    };

    return (
        <div className="mb-8 flex flex-col pt-8">
            <PageHeader
                title={title}
                eyebrow={eyebrow}
                asideIcon={Layers3}
                description={description}
                asideLabel="In this collection"
                asideValue={<>{formatNumber(items.length)} media</>}
            />

            <div className="pt-6">
                <FormProvider {...form}>
                    <form aria-label="Collection editor" onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col gap-6">
                        <FieldSet disabled={isSubmitting}>
                            <div className="grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-10 max-lg:grid-cols-1">
                                <div className="flex min-w-0 flex-col gap-7">
                                    <Card>
                                        <CardHeader>
                                            <CardTitle>Collection details</CardTitle>
                                        </CardHeader>
                                        <CardContent>
                                            <FieldGroup className="gap-5">
                                                <FormTextField
                                                    name="title"
                                                    label="Title"
                                                    disabled={isSubmitting}
                                                    control={form.control}
                                                    id={`${fieldId}-title`}
                                                    placeholder="Ex: The Dune universe"
                                                />
                                                <Controller
                                                    name="description"
                                                    control={form.control}
                                                    render={({ field, fieldState }) =>
                                                        <Field data-invalid={fieldState.invalid} data-disabled={isSubmitting}>
                                                            <FieldLabel htmlFor={`${fieldId}-description`}>
                                                                Description
                                                            </FieldLabel>
                                                            <Textarea
                                                                {...field}
                                                                rows={4}
                                                                value={field.value ?? ""}
                                                                id={`${fieldId}-description`}
                                                                aria-invalid={fieldState.invalid}
                                                                placeholder="What is this collection about?"
                                                            />
                                                            <div className="flex items-center justify-between">
                                                                <FieldError errors={[fieldState.error]}/>
                                                                <span className="text-[10px] tabular-nums text-muted-foreground">
                                                                    {field.value?.length || 0} / 400
                                                                </span>
                                                            </div>
                                                        </Field>
                                                    }
                                                />
                                            </FieldGroup>
                                        </CardContent>
                                    </Card>

                                    <CollectionItemsEditor
                                        disabled={isSubmitting}
                                    />
                                </div>

                                <aside className="rounded-xl border p-5 shadow-xs sm:p-6">
                                    <FieldGroup className="gap-6">
                                        <Controller
                                            name="privacy"
                                            control={form.control}
                                            render={({ field, fieldState }) =>
                                                <Field data-invalid={fieldState.invalid} data-disabled={isSubmitting}>
                                                    <FieldSet>
                                                        <FieldLegend id={`${fieldId}-privacy`} className="text-sm font-semibold mb-3">
                                                            Visibility
                                                        </FieldLegend>
                                                        <RadioGroup
                                                            value={field.value}
                                                            onValueChange={field.onChange}
                                                            aria-invalid={fieldState.invalid}
                                                            aria-labelledby={`${fieldId}-privacy`}
                                                        >
                                                            {[PrivacyType.PRIVATE, PrivacyType.RESTRICTED, PrivacyType.PUBLIC].map((pt) =>
                                                                <Field key={pt} orientation="horizontal" className="mb-2">
                                                                    <RadioGroupItem
                                                                        value={pt}
                                                                        id={`${fieldId}-privacy-${pt}`}
                                                                    />
                                                                    <FieldContent>
                                                                        <FieldLabel
                                                                            htmlFor={`${fieldId}-privacy-${pt}`}
                                                                            className="flex items-center gap-1.5 font-normal"
                                                                        >
                                                                            <PrivacyIcon type={pt}/>
                                                                            {pt === PrivacyType.RESTRICTED
                                                                                ? "Profile Only" : pt === PrivacyType.PRIVATE
                                                                                    ? "Only Me" : "Public"
                                                                            }
                                                                        </FieldLabel>
                                                                        <FieldDescription className="text-xs">
                                                                            {pt === PrivacyType.PRIVATE &&
                                                                                <span>
                                                                            Visible only to you on MyLists. Hidden from profiles
                                                                            and discovery (unless shared via a secret link).
                                                                        </span>
                                                                            }
                                                                            {pt === PrivacyType.RESTRICTED &&
                                                                                <span>
                                                                            Hidden from community discovery. Visible to people
                                                                            who can view your profile: everyone if public,
                                                                            signed-in users if restricted, approved followers
                                                                            if private.
                                                                        </span>
                                                                            }
                                                                            {pt === PrivacyType.PUBLIC &&
                                                                                <span>
                                                                            Visible to everyone by direct link and in community
                                                                            discovery, even if your account is private.
                                                                        </span>
                                                                            }
                                                                        </FieldDescription>
                                                                    </FieldContent>
                                                                </Field>
                                                            )}
                                                        </RadioGroup>
                                                    </FieldSet>
                                                    <FieldError errors={[fieldState.error]}/>
                                                </Field>
                                            }
                                        />

                                        <FormSwitchField
                                            name="ordered"
                                            disabled={isSubmitting}
                                            label="Ranked list"
                                            control={form.control}
                                            id={`${fieldId}-ordered`}
                                            className="border-t pt-5"
                                            labelClassName="text-sm font-semibold"
                                            description="Show numbered ranks. Drag titles or use the arrows to change their order."
                                        />
                                    </FieldGroup>
                                </aside>
                            </div>
                        </FieldSet>

                        <div className="sticky bottom-0 flex flex-col gap-3 border-t bg-background/95 py-4 backdrop-blur-sm">
                            <FormError/>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="ml-auto flex items-center gap-2">
                                    <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
                                        Cancel
                                    </Button>
                                    <LoadingButton type="submit" isLoading={isSubmitting} disabled={!isDirty} icon={<Save data-icon="inline-start"/>}>
                                        {submitLabel}
                                    </LoadingButton>
                                </div>
                            </div>
                        </div>
                    </form>
                </FormProvider>
            </div>
        </div>
    );
};
