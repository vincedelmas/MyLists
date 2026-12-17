import {cn} from "@/lib/utils/classnames";
import type {ReactNode} from "react";
import {Check, ChevronLeft, X} from "lucide-react";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {normalizeActivityFilter} from "@/lib/utils/media/activity";
import {useSyncedDraft} from "@/lib/client/hooks/use-synced-draft";
import {Field, FieldError, FieldLabel} from "@/lib/client/components/ui/field";
import {getActivityYearOptions} from "@/lib/client/components/media/browse/media-filter.utils";
import {mediaActivityFilterSchema, type MediaActivityFilter} from "@/lib/schemas/media-filters.schema";


interface FilterOptionRowProps {
    label: string;
    checked: boolean;
    dotColor?: string;
    className?: string;
    disabled?: boolean;
    checkboxRole?: boolean;
    trailing?: ReactNode;
    onToggle?: () => void;
    labelClassName?: string;
    dataSaveFeedback?: string;
    dataDisabled?: boolean;
}


export const FilterOptionRow = (props: FilterOptionRowProps) => {
    const {
        label, checked, dotColor, checkboxRole, className, labelClassName,
        trailing, onToggle, disabled, dataSaveFeedback, dataDisabled,
    } = props;

    const rowTone = checked ? "bg-brand/10 hover:bg-brand/15" : "hover:bg-muted/60";
    const role = checkboxRole ? "checkbox" : undefined;
    const ariaChecked = checkboxRole ? checked : undefined;
    const ariaPressed = !checkboxRole ? checked : undefined;

    const content = (
        <>
            {onToggle &&
                <span
                    aria-hidden="true"
                    className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center rounded-lg border transition-colors max-sm:size-5",
                        checked ? "border-brand bg-brand text-primary-foreground" : "border-muted-foreground/50 bg-transparent",
                    )}
                >
                    {checked && <Check className="size-3 stroke-[2.75] max-sm:size-3.5"/>}
                </span>
            }
            {dotColor &&
                <span
                    aria-hidden="true"
                    style={{ backgroundColor: dotColor }}
                    className="size-2 shrink-0 rounded-full max-sm:size-2.5"
                />
            }
            <span className={cn(
                "min-w-0 flex-1 truncate",
                checked && "font-medium text-foreground",
                labelClassName,
            )}>
                {label}
            </span>
        </>
    );

    const rowTextClass = "flex items-center gap-2 text-left text-xs max-sm:gap-3 max-sm:text-base";

    if (!trailing && onToggle) {
        return (
            <button
                type="button"
                role={role}
                onClick={onToggle}
                disabled={disabled}
                aria-checked={ariaChecked}
                aria-pressed={ariaPressed}
                className={cn(
                    rowTextClass,
                    "h-8 w-full shrink-0 rounded-md px-2 transition-colors outline-none " +
                    "focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 " +
                    "max-sm:h-11 max-sm:rounded-lg max-sm:px-3",
                    rowTone,
                    className,
                )}
            >
                {content}
            </button>
        );
    }

    return (
        <div
            data-disabled={dataDisabled}
            data-save-feedback={dataSaveFeedback}
            className={cn(
                "group flex h-8 shrink-0 items-center gap-1 rounded-md px-1.5 transition-colors " +
                "max-sm:h-11 max-sm:rounded-lg max-sm:px-2.5",
                rowTone,
                className,
            )}
        >
            {onToggle ?
                <button
                    type="button"
                    role={role}
                    onClick={onToggle}
                    disabled={disabled}
                    aria-checked={ariaChecked}
                    aria-pressed={ariaPressed}
                    className={cn(
                        rowTextClass,
                        "h-full min-w-0 flex-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                        "disabled:cursor-not-allowed disabled:opacity-50",
                    )}
                >
                    {content}
                </button>
                :
                <div className={cn(rowTextClass, "h-full min-w-0 flex-1 px-1")}>
                    {content}
                </div>
            }
            {trailing}
        </div>
    );
};


type FilterPanelHeaderProps = {
    onClose: () => void;
} & (
    | { label: string; onBack: () => void; dotColor?: string; children?: never }
    | { children: ReactNode; label?: never; onBack?: never; dotColor?: never }
    );


export const FilterPanelHeader = ({ label, dotColor, onBack, onClose, children }: FilterPanelHeaderProps) => (
    <div className={cn(
        "flex shrink-0 items-center justify-between gap-2 border-b border-border/70 py-1.5 max-sm:py-2.5",
        onBack ? "px-2 max-sm:px-3" : "px-3 max-sm:px-4",
    )}>
        {onBack ?
            <Button
                size="xs"
                type="button"
                variant="hover"
                onClick={onBack}
                title="Back to all filters"
                className="h-auto min-w-0 gap-1.5 rounded-md px-2 py-1 font-semibold text-foreground
                max-sm:min-h-10 max-sm:gap-2 max-sm:rounded-lg max-sm:px-2.5 max-sm:py-2 max-sm:text-base"
            >
                <ChevronLeft className="size-3.5 shrink-0 text-muted-foreground max-sm:size-5"/>
                {dotColor &&
                    <span
                        aria-hidden="true"
                        style={{ backgroundColor: dotColor }}
                        className="size-2 shrink-0 rounded-full max-sm:size-2.5"
                    />
                }
                <span className="truncate">{label}</span>
            </Button>
            :
            children
        }
        <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            onClick={onClose}
            aria-label="Close filters"
            className="shrink-0 text-muted-foreground hover:text-foreground max-sm:size-10"
        >
            <X className="size-3.5 max-sm:size-5"/>
        </Button>
    </div>
);


interface PopoverResetFooterProps {
    hasActive: boolean;
    leading?: ReactNode;
    onReset: () => void;
}


export const PopoverResetFooter = ({ leading, hasActive, onReset }: PopoverResetFooterProps) => {
    if (!leading && !hasActive) return null;

    return (
        <div className={cn(
            "flex shrink-0 items-center gap-2 border-t border-border/70 bg-muted/25 px-2.5 py-2 max-sm:px-3.5 max-sm:py-3",
            leading ? "justify-between" : "justify-end",
        )}>
            {leading}
            {hasActive &&
                <Button
                    size="xs"
                    type="button"
                    variant="ghost"
                    onClick={onReset}
                    onMouseDown={ev => ev.preventDefault()}
                    className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground max-sm:h-10 max-sm:px-3 max-sm:text-sm"
                >
                    Reset
                </Button>
            }
        </div>
    );
};


interface ActivityMonthInputsProps {
    id: string;
    endMonth: string;
    compact?: boolean;
    endError?: string;
    disabled?: boolean;
    startMonth: string;
    startError?: string;
    onChange: (next: { startMonth: string; endMonth: string }) => void;
}


export const ActivityMonthInputs = (props: ActivityMonthInputsProps) => {
    const { id, disabled, startMonth, endMonth, onChange, endError, startError, compact = false } = props;

    const fields: { key: string; label: string; value: string; error?: string; onUpdate: (value: string) => void }[] = [{
        key: "start",
        label: "From",
        value: startMonth,
        error: startError,
        onUpdate: (value: string) => onChange({ startMonth: value, endMonth }),
    }, {
        key: "end",
        label: "To",
        value: endMonth,
        error: endError,
        onUpdate: (value: string) => onChange({ startMonth, endMonth: value }),
    }];

    return (
        <div className={cn("grid gap-2", compact ? "grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3" : "grid-cols-1 gap-3 @sm/field-group:grid-cols-2")}>
            {fields.map(field =>
                <Field key={field.key} data-invalid={!!field.error}>
                    <FieldLabel
                        htmlFor={`${id}-${field.key}`}
                        className={cn(compact ? "text-[11px] max-sm:text-sm" : "text-xs", "text-muted-foreground")}
                    >
                        {field.label}
                    </FieldLabel>
                    <Input
                        type="month"
                        value={field.value}
                        disabled={disabled}
                        id={`${id}-${field.key}`}
                        aria-invalid={!!field.error}
                        onChange={ev => field.onUpdate(ev.target.value)}
                        className={compact ? "h-8 text-xs max-sm:h-11 max-sm:text-base" : "max-sm:h-11"}
                    />
                    {field.error && <FieldError>{field.error}</FieldError>}
                </Field>
            )}
        </div>
    );
};


interface ActivityFilterStateOptions {
    commitInvalid?: boolean;
    value?: MediaActivityFilter;
    availableYears?: readonly number[];
    onChange: (next: MediaActivityFilter | undefined) => void;
}


export const useActivityFilterState = ({ value, availableYears = [], commitInvalid = false, onChange }: ActivityFilterStateOptions) => {
    const hasMonthRange = Boolean(value?.startMonth || value?.endMonth);
    const committedKey = `${value?.year ?? ""}|${value?.startMonth ?? ""}|${value?.endMonth ?? ""}`;

    const { draft, setDraft } = useSyncedDraft(committedKey, () => ({
        showCustom: hasMonthRange,
        endMonth: value?.endMonth ?? "",
        startMonth: value?.startMonth ?? "",
    }));

    const years = getActivityYearOptions(availableYears, value?.year);
    const customActive = draft.showCustom || hasMonthRange;

    const parsed = customActive && (draft.startMonth || draft.endMonth)
        ? mediaActivityFilterSchema.safeParse({
            ...(draft.startMonth && { startMonth: draft.startMonth }),
            ...(draft.endMonth && { endMonth: draft.endMonth }),
        })
        : null;

    const endMonthError = parsed && !parsed.success ? parsed.error.issues.find(i => i.path[0] === "endMonth")?.message : undefined;
    const startMonthError = parsed && !parsed.success ? parsed.error.issues.find(i => i.path[0] === "startMonth")?.message : undefined;

    const applyMonths = (startMonth: string, endMonth: string) => {
        const next = normalizeActivityFilter({
            ...(startMonth && { startMonth }),
            ...(endMonth && { endMonth }),
        });

        if (!next) {
            setDraft({ showCustom: true, startMonth, endMonth }, "||");
            onChange(undefined);
            return;
        }

        const validated = mediaActivityFilterSchema.safeParse(next);
        if (validated.success) {
            const nextKey = `|${validated.data.startMonth ?? ""}|${validated.data.endMonth ?? ""}`;
            setDraft({ showCustom: true, startMonth, endMonth }, nextKey);
            onChange(validated.data);
            return;
        }

        if (commitInvalid) {
            const nextKey = `|${startMonth}|${endMonth}`;
            setDraft({ showCustom: true, startMonth, endMonth }, nextKey);
            onChange(next);
            return;
        }

        setDraft({ showCustom: true, startMonth, endMonth });
    };

    const selectYear = (year: number | undefined) => {
        setDraft({ showCustom: false, startMonth: "", endMonth: "" }, `${year ?? ""}||`);
        onChange(year !== undefined ? { year } : undefined);
    };

    const reset = () => selectYear(undefined);

    const openCustomRange = () => {
        if (customActive) return;
        setDraft({ showCustom: true, startMonth: "", endMonth: "" }, "||");
        if (value?.year !== undefined) onChange(undefined);
    };

    const toggleCustomRange = () => (customActive ? reset() : openCustomRange());

    return {
        years,
        draft,
        reset,
        selectYear,
        customActive,
        endMonthError,
        openCustomRange,
        startMonthError,
        toggleCustomRange,
        updateMonths: ({ startMonth, endMonth }: { startMonth: string; endMonth: string }) => applyMonths(startMonth, endMonth),
    };
};
