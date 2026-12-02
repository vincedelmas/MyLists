import {cn} from "@/lib/utils/classnames";
import {type ReactNode, useId} from "react";
import {Switch} from "@/lib/client/components/ui/switch";
import {Field, FieldContent, FieldDescription, FieldError, FieldLabel} from "@/lib/client/components/ui/field";
import {type Control, type FieldPathByValue, type FieldValues, useController} from "react-hook-form";


interface FormSwitchFieldProps<T extends FieldValues, TName extends FieldPathByValue<T, boolean>> {
    name: TName;
    id?: string;
    label: ReactNode;
    disabled?: boolean;
    className?: string;
    control: Control<T>;
    description?: ReactNode;
    labelClassName?: string;
}


export function FormSwitchField<T extends FieldValues, TName extends FieldPathByValue<T, boolean>>(props: FormSwitchFieldProps<T, TName>) {
    const { control, name, label, description, id, disabled, className, labelClassName } = props;

    const generatedId = useId();
    const switchId = id ?? generatedId;
    const { field, fieldState } = useController({ control, name });
    const isDisabled = disabled || field.disabled;

    const describedBy = [
        description ? `${switchId}-description` : undefined,
        fieldState.error?.message ? `${switchId}-error` : undefined,
    ].filter(Boolean).join(" ") || undefined;

    return (
        <Field
            orientation="horizontal"
            data-disabled={isDisabled}
            data-invalid={fieldState.invalid}
            className={cn("justify-between gap-4", className)}
        >
            <FieldContent>
                <FieldLabel htmlFor={switchId} className={labelClassName}>
                    {label}
                </FieldLabel>
                {description &&
                    <FieldDescription id={`${switchId}-description`}>
                        {description}
                    </FieldDescription>
                }
                <FieldError
                    id={`${switchId}-error`}
                    errors={[fieldState.error]}
                />
            </FieldContent>
            <Switch
                id={switchId}
                ref={field.ref}
                name={field.name}
                onBlur={field.onBlur}
                disabled={isDisabled}
                checked={field.value}
                aria-invalid={fieldState.invalid}
                onCheckedChange={field.onChange}
                aria-describedby={describedBy}
            />
        </Field>
    );
}
