import {EyeOff, ListOrdered, Shuffle} from "lucide-react";
import {type Dispatch, type SetStateAction, useId} from "react";
import {RadioGroup} from "@/lib/client/components/ui/radio-group";
import {Controller, useFormContext, useWatch} from "react-hook-form";
import {FormTextField} from "@/lib/client/components/forms/FormTextField";
import {RadioOptionCard} from "@/lib/client/components/forms/RadioOptionCard";
import {CuratedMediaManager} from "@/lib/client/components/user-settings/CuratedMediaManager";
import {Field, FieldError, FieldGroup, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import type {HighlightedMediaResolvedItem, HighlightedMediaSettings, HighlightedMediaTab} from "@/lib/types/profile-custom.types";


interface TabCustomContentProps {
    disabled?: boolean;
    activeTab: HighlightedMediaTab;
    previewCache: Record<string, HighlightedMediaResolvedItem>;
    setPreviewCache: Dispatch<SetStateAction<Record<string, HighlightedMediaResolvedItem>>>;
}


const modeOptions = [
    { value: "random", label: "Random favorites", description: "Rotate through favorites from this list.", icon: Shuffle },
    { value: "curated", label: "Choose titles", description: "Pick and order up to seven titles yourself.", icon: ListOrdered },
    { value: "disabled", label: "Hide section", description: "Do not show this section on your profile.", icon: EyeOff },
] as const;


export const TabCustomContent = ({ activeTab, disabled, previewCache, setPreviewCache }: TabCustomContentProps) => {
    const fieldId = useId();
    const { control } = useFormContext<HighlightedMediaSettings>();
    const activeMode = useWatch({ control, name: `${activeTab}.mode` });

    return (
        <FieldGroup className="gap-5">
            <FormTextField
                maxLength={50}
                control={control}
                disabled={disabled}
                label="Section title"
                id={`${fieldId}-title`}
                name={`${activeTab}.title`}
                placeholder="Highlighted media"
                description="This heading appears above the media on your profile."
            />

            <Controller
                control={control}
                name={`${activeTab}.mode`}
                render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid} data-disabled={disabled}>
                        <FieldSet>
                            <FieldLegend id={`${fieldId}-mode`} variant="label">
                                What to show
                            </FieldLegend>
                            <RadioGroup
                                value={field.value}
                                disabled={disabled}
                                onValueChange={field.onChange}
                                aria-invalid={fieldState.invalid}
                                aria-labelledby={`${fieldId}-mode`}
                                className="grid gap-3 sm:grid-cols-3"
                            >
                                {modeOptions.map((option) => {
                                    const Icon = option.icon;

                                    return (
                                        <RadioOptionCard
                                            key={option.value}
                                            disabled={disabled}
                                            value={option.value}
                                            description={option.description}
                                            id={`${fieldId}-mode-${option.value}`}
                                            label={
                                                <>
                                                    <Icon className="size-3.5 text-muted-foreground"/>
                                                    {option.label}
                                                </>
                                            }
                                        />
                                    );
                                })}
                            </RadioGroup>
                        </FieldSet>
                        <FieldError errors={[fieldState.error]}/>
                    </Field>
                )}
            />

            {activeMode === "curated" &&
                <CuratedMediaManager
                    activeTab={activeTab}
                    previewCache={previewCache}
                    setPreviewCache={setPreviewCache}
                />
            }
        </FieldGroup>
    );
};
