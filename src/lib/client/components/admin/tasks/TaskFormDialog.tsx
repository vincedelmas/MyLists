import {useId, useState} from "react";
import {Settings2} from "lucide-react";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {Checkbox} from "@/lib/client/components/ui/checkbox";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import type {TaskInputProperty, TaskMetadata} from "@/lib/types/tasks.types";
import {formatTaskLabel} from "@/lib/client/components/admin/tasks/task-form.utils";
import {useAdminTriggerTaskMutation} from "@/lib/client/react-query/query-mutations/admin.mutations";
import {Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue} from "@/lib/client/components/ui/select";
import {Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger} from "@/lib/client/components/ui/dialog";


const getArrayEnum = (prop: TaskInputProperty) =>
    prop.type === "array" && prop.items && !Array.isArray(prop.items)
        ? prop.items.enum?.filter((v): v is string => typeof v === "string")
        : undefined;


function getInitialValues(properties: Record<string, TaskInputProperty>) {
    const values: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(properties)) {
        if (prop.default !== undefined) values[key] = prop.default;
        else if (prop.type === "boolean") values[key] = false;
        else if (getArrayEnum(prop)?.length) values[key] = [];
        else values[key] = "";
    }
    return values;
}


function buildPayload(values: Record<string, unknown>, properties: Record<string, TaskInputProperty>) {
    const payload: Record<string, unknown> = {};

    for (const [key, prop] of Object.entries(properties)) {
        const raw = values[key];
        if (prop.type === "boolean") {
            payload[key] = Boolean(raw);
        }
        else if (getArrayEnum(prop)?.length) {
            if (Array.isArray(raw) && raw.length > 0) payload[key] = raw;
        }
        else if (prop.type === "array") {
            const parts = String(raw ?? "").split(",").map(s => s.trim()).filter(Boolean);
            if (parts.length > 0) {
                const itemType = !Array.isArray(prop.items) ? prop.items?.type : undefined;
                payload[key] = itemType === "number" || itemType === "integer" ? parts.map(Number) : parts;
            }
        }
        else if (prop.type === "number" || prop.type === "integer") {
            if (raw !== "" && raw !== undefined) payload[key] = Number(raw);
        }
        else if (raw !== "" && raw !== undefined) {
            payload[key] = raw;
        }
    }

    return payload;
}


export function TaskFormDialog({ task }: { task: TaskMetadata }) {
    const baseId = useId();
    const { properties, required = [] } = task.inputSchema;
    const requiredFields = new Set(required);
    const triggerTaskMutation = useAdminTriggerTaskMutation({ noErrorToast: true });

    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [values, setValues] = useState(() => getInitialValues(properties));

    const setValue = (key: string, value: unknown) => setValues(prev => ({ ...prev, [key]: value }));

    const handleOpenChange = (nextOpen: boolean) => {
        if (triggerTaskMutation.isPending) return;
        if (nextOpen) {
            setError(null);
            setValues(getInitialValues(properties));
        }
        setOpen(nextOpen);
    };

    const handleSubmit = () => {
        setError(null);

        triggerTaskMutation.mutate(
            { data: { taskName: task.name, input: buildPayload(values, properties) } },
            {
                onSuccess: () => setOpen(false),
                onError: (err) => setError(err instanceof Error ? err.message : "Failed to run task."),
            },
        );
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogTrigger
                render={
                    <LoadingButton
                        size="sm"
                        isLoading={triggerTaskMutation.isPending}
                        icon={<Settings2 data-icon="inline-start"/>}
                        aria-label={`Configure ${formatTaskLabel(task.name)}`}
                    />
                }
            >
                {triggerTaskMutation.isPending ? "Running" : "Configure"}
            </DialogTrigger>

            <DialogContent showCloseButton={!triggerTaskMutation.isPending} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
                <form onSubmit={e => { e.preventDefault(); handleSubmit(); }} className="flex flex-col gap-4">
                    <DialogHeader>
                        <DialogTitle>{formatTaskLabel(task.name)}</DialogTitle>
                        <DialogDescription>{task.description}</DialogDescription>
                    </DialogHeader>

                    <FieldSet disabled={triggerTaskMutation.isPending}>
                        <FieldGroup className="py-2">
                            {Object.entries(properties).map(([name, prop]) => {
                                const fieldId = `${baseId}-${name}`;
                                const isRequired = requiredFields.has(name);
                                const type = prop.type ?? "string";
                                const enumValues = prop.enum?.filter((v): v is string => typeof v === "string");
                                const arrayEnum = getArrayEnum(prop);
                                const val = values[name];

                                if (type === "boolean") {
                                    return (
                                        <Field key={name} orientation="horizontal">
                                            <Checkbox id={fieldId} checked={Boolean(val)} onCheckedChange={checked => setValue(name, Boolean(checked))}/>
                                            <FieldContent>
                                                <FieldLabel htmlFor={fieldId}>{formatTaskLabel(name)}</FieldLabel>
                                                {prop.description && <FieldDescription className="text-xs">{prop.description}</FieldDescription>}
                                            </FieldContent>
                                        </Field>
                                    );
                                }

                                if (arrayEnum?.length) {
                                    const selected = Array.isArray(val) ? val as string[] : [];
                                    return (
                                        <Field key={name}>
                                            <FieldSet>
                                                <FieldLegend variant="label">{formatTaskLabel(name)}</FieldLegend>
                                                <FieldGroup data-slot="checkbox-group" className="grid grid-cols-2 gap-2 rounded-md border p-3">
                                                    {arrayEnum.map(option =>
                                                        <Field key={option} orientation="horizontal">
                                                            <Checkbox
                                                                id={`${fieldId}-${option}`}
                                                                checked={selected.includes(option)}
                                                                onCheckedChange={checked => setValue(name, checked ? [...selected, option] : selected.filter(v => v !== option))}
                                                            />
                                                            <FieldLabel htmlFor={`${fieldId}-${option}`} className="font-normal capitalize">{option}</FieldLabel>
                                                        </Field>
                                                    )}
                                                </FieldGroup>
                                            </FieldSet>
                                            {prop.description && <FieldDescription className="text-xs">{prop.description}</FieldDescription>}
                                        </Field>
                                    );
                                }

                                return (
                                    <Field key={name}>
                                        <FieldLabel htmlFor={fieldId}>
                                            {formatTaskLabel(name)}
                                            {isRequired && <span className="ml-1 text-destructive">*</span>}
                                        </FieldLabel>
                                        {enumValues?.length ?
                                            <Select
                                                value={String(val ?? "")}
                                                items={enumValues.map(v => ({ label: v, value: v }))}
                                                onValueChange={next => { if (next !== null) setValue(name, next); }}
                                            >
                                                <SelectTrigger id={fieldId} className="w-full">
                                                    <SelectValue placeholder={`Select ${name.toLowerCase()}`}/>
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectGroup>
                                                        {enumValues.map(option => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                                                    </SelectGroup>
                                                </SelectContent>
                                            </Select>
                                            : type === "number" || type === "integer" ?
                                                <Input
                                                    id={fieldId}
                                                    type="number"
                                                    min={prop.minimum}
                                                    max={prop.maximum}
                                                    required={isRequired}
                                                    value={String(val ?? "")}
                                                    onChange={e => setValue(name, e.target.value)}
                                                    step={prop.multipleOf ?? (type === "integer" ? 1 : undefined)}
                                                />
                                                :
                                                <Input
                                                    id={fieldId}
                                                    required={isRequired}
                                                    minLength={prop.minLength}
                                                    maxLength={prop.maxLength}
                                                    value={String(val ?? "")}
                                                    onChange={e => setValue(name, e.target.value)}
                                                    placeholder={type === "array" ? "Comma-separated values (e.g. 1, 2, 3)" : undefined}
                                                    type={prop.format === "email" ? "email" : name === "password" ? "password" : "text"}
                                                />
                                        }
                                        {prop.description && <FieldDescription className="text-xs">{prop.description}</FieldDescription>}
                                    </Field>
                                );
                            })}
                        </FieldGroup>
                    </FieldSet>

                    {error &&
                        <p className="rounded-lg border border-destructive/25 bg-destructive/10 p-2.5 text-xs text-destructive">
                            {error}
                        </p>
                    }

                    <DialogFooter>
                        <Button type="button" variant="outline" disabled={triggerTaskMutation.isPending} onClick={() => handleOpenChange(false)}>
                            Cancel
                        </Button>
                        <LoadingButton type="submit" isLoading={triggerTaskMutation.isPending}>
                            Run task
                        </LoadingButton>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
