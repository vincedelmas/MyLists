import type {ReactNode} from "react";
import {RadioGroupItem} from "@/lib/client/components/ui/radio-group";
import {FieldContent, FieldDescription, FieldTitle} from "@/lib/client/components/ui/field";


interface RadioOptionCardProps {
    id: string;
    value: string;
    label: ReactNode;
    disabled?: boolean;
    description: ReactNode;
}


export function RadioOptionCard({ id, value, label, description, disabled }: RadioOptionCardProps) {
    const descriptionId = `${id}-description`;

    return (
        <label
            htmlFor={id}
            data-disabled={disabled}
            className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 transition-colors
            hover:border-foreground/25 has-data-checked:border-brand/50 has-data-checked:bg-brand/5
            data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50"
        >
            <RadioGroupItem id={id} value={value} className="mt-0.5" aria-describedby={descriptionId}/>
            <FieldContent>
                <FieldTitle>
                    {label}
                </FieldTitle>
                <FieldDescription id={descriptionId} className="mt-1 text-xs leading-relaxed">
                    {description}
                </FieldDescription>
            </FieldContent>
        </label>
    );
}
