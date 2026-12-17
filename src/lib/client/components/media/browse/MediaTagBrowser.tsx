import {useId, useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {Square, SquareCheck} from "lucide-react";
import {Button} from "@/lib/client/components/ui/button";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {searchMediaFilterOptions} from "@/lib/client/components/media/browse/filter-search";
import {AppliedSearchFilterChip} from "@/lib/client/components/search/AppliedSearchFilterChip";
import {Field, FieldDescription, FieldError, FieldLabel} from "@/lib/client/components/ui/field";


interface MediaTagBrowserProps {
    label: string;
    error?: string;
    value: string[];
    options: string[];
    disabled?: boolean;
    maxSelected?: number;
    onChange: (values: string[]) => void;
}


export const MediaTagBrowser = ({ label, options, value, onChange, disabled, error, maxSelected }: MediaTagBrowserProps) => {
    const id = useId();
    const [search, setSearch] = useState("");
    const results = searchMediaFilterOptions(options, search);
    const atLimit = maxSelected !== undefined && value.length >= maxSelected;

    return (
        <Field data-invalid={!!error} data-disabled={disabled}>
            <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor={id}>
                    {label}
                </FieldLabel>
                <FieldDescription>
                    {options.length} available · {value.length} selected
                </FieldDescription>
            </div>
            {value.length > 0 &&
                <div className="flex flex-col gap-2 border-l-2 border-brand/40 pl-3" role="group" aria-label={`Selected ${label.toLowerCase()}`}>
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">
                            Selected
                        </span>
                        <Button type="button" size="xs" variant="ghost" disabled={disabled} onClick={() => onChange([])}>
                            Clear selected {label.toLowerCase()}
                        </Button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {value.map(name =>
                            <AppliedSearchFilterChip
                                key={name}
                                label={name}
                                disabled={disabled}
                                onRemove={() => onChange(value.filter(item => item !== name))}
                            />
                        )}
                    </div>
                </div>
            }

            <SearchInput
                id={id}
                value={search}
                disabled={disabled}
                aria-invalid={!!error}
                onChange={ev => setSearch(ev.target.value)}
                aria-describedby={error ? `${id}-error` : undefined}
                placeholder="Find a tag..."
                onKeyDown={ev => {
                    if (ev.key === "Escape" && search) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        setSearch("");
                    }
                    if (ev.key === "Enter" && !ev.nativeEvent.isComposing) {
                        ev.preventDefault();
                    }
                }}
            />

            {results.length > 0 ?
                <div
                    role="region"
                    aria-label={`${label} directory`}
                    className="max-h-65 overflow-y-auto scrollbar-thin overscroll-contain pr-1"
                >
                    <div className="flex flex-col gap-0.5">
                        {results.map(name => {
                            const selected = value.includes(name);

                            const toggle = () => {
                                onChange(selected ? value.filter(item => item !== name) : [...value, name]);
                            }

                            return (
                                <div key={name} className="flex w-full min-w-0 items-center gap-1">
                                    <Button
                                        size="sm"
                                        type="button"
                                        variant="hover"
                                        onClick={toggle}
                                        aria-pressed={selected}
                                        disabled={disabled || (atLimit && !selected)}
                                        aria-label={selected ? `Deselect ${label.toLowerCase()}: ${name}` : `Select ${label.toLowerCase()}: ${name}`}
                                        className={cn("h-auto min-h-10 min-w-0 flex-1 justify-start whitespace-normal " +
                                            "wrap-break-word text-left", selected && "bg-brand/5 text-brand")}
                                    >
                                        {selected
                                            ? <SquareCheck data-icon="inline-start"/>
                                            : <Square data-icon="inline-start"/>
                                        }
                                        <span className="min-w-0 flex-1 wrap-break-word">
                                            {name}
                                        </span>
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                </div>
                :
                <FieldDescription>
                    {search ? "No matching tags." : "No tags created yet."}
                </FieldDescription>
            }

            {atLimit &&
                <FieldDescription>
                    Choose up to {maxSelected} tags. Remove one to select another.
                </FieldDescription>
            }

            <FieldError id={`${id}-error`}>{error}</FieldError>
        </Field>
    );
};
