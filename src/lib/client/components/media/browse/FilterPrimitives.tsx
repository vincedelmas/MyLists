import {cn} from "@/lib/utils/classnames";
import type {ReactNode} from "react";
import type {MediaType} from "@/lib/utils/enums";
import {capitalize} from "@/lib/utils/formatting/text";
import {Check, ChevronLeft, ChevronRight, X} from "lucide-react";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";


export const FilterOptionsError = ({ noun, onRetry }: { noun: string; onRetry?: () => void }) => (
    <div className="p-2.5 max-sm:p-4">
        <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-2 text-xs max-sm:text-sm">
                <span>Couldn’t load {noun}.</span>
                {onRetry &&
                    <Button type="button" variant="ghost" size="xs" onClick={onRetry} className="max-sm:h-9 max-sm:px-3 max-sm:text-sm">
                        Retry
                    </Button>
                }
            </AlertDescription>
        </Alert>
    </div>
);


export const FilterAsyncView = ({ label, noun, dotColor, error, onBack, onClose, onRetry }: {
    noun: string;
    label: string;
    error: boolean;
    dotColor?: string;
    onBack: () => void;
    onClose?: () => void;
    onRetry?: () => void;
}) => (
    <div className="flex min-h-0 flex-1 flex-col">
        <FilterPanelHeader label={label} onClose={onClose} dotColor={dotColor} onBack={onBack}/>
        {error ?
            <FilterOptionsError noun={noun} onRetry={onRetry}/>
            :
            <div role="status" className="flex flex-1 items-center justify-center py-14">
                <Spinner className="size-6 max-sm:size-8"/>
            </div>
        }
    </div>
);


export const FilterMediaTypePicker = ({ mediaTypes, value, getCount, onChange }: {
    value: MediaType;
    mediaTypes: readonly MediaType[];
    getCount: (type: MediaType) => number;
    onChange: (type: MediaType) => void;
}) => (
    <>
        <span className="px-2 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground max-sm:px-3 max-sm:pt-2 max-sm:pb-1.5 max-sm:text-xs">
            Scoped by media type
        </span>
        <ToggleGroup
            size="sm"
            variant="brand"
            value={[value]}
            aria-label="Filter media type"
            className="grid w-full grid-cols-2 gap-1 px-1 pb-1.5 max-sm:gap-2 max-sm:px-0 max-sm:pb-2"
            onValueChange={vals => vals[0] && onChange(vals[0] as MediaType)}
        >
            {mediaTypes.map(type => {
                const count = getCount(type);
                return (
                    <ToggleGroupItem
                        key={type}
                        value={type}
                        aria-label={`${capitalize(type)} filters`}
                        className="h-7 min-w-0 justify-start gap-1.5 rounded-md border-border/70 px-2 text-xs font-medium hover:bg-muted/50 hover:text-foreground aria-pressed:border-brand/45 aria-pressed:bg-brand/10 aria-pressed:text-foreground max-sm:h-11 max-sm:gap-2 max-sm:rounded-lg max-sm:px-3 max-sm:text-sm"
                    >
                        <MainThemeIcon type={type} className="size-3.5 max-sm:size-4"/>
                        <span className="truncate capitalize">{type}</span>
                        {count > 0 && <FilterCountBadge className="ml-auto">{count}</FilterCountBadge>}
                    </ToggleGroupItem>
                );
            })}
        </ToggleGroup>
    </>
);


export const FilterCountBadge = ({ children, className }: { children: ReactNode; className?: string }) => (
    <Badge
        variant="secondary"
        className={cn(
            "h-auto border-0 bg-brand/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums leading-none text-brand " +
            "max-sm:px-2 max-sm:py-0.5 max-sm:text-xs",
            className,
        )}
    >
        {children}
    </Badge>
);


export const FilterMenuRow = ({ label, hint, icon, badge, onClick }: {
    label: string;
    hint?: string;
    icon: ReactNode;
    badge?: ReactNode;
    onClick: () => void;
}) => (
    <button
        type="button"
        onClick={onClick}
        className="flex h-8 w-full shrink-0 items-center justify-between gap-2 rounded-md px-2 text-left text-xs transition-colors hover:bg-muted/60 outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:h-12 max-sm:gap-3 max-sm:rounded-lg max-sm:px-3 max-sm:text-base"
    >
        <span className="flex min-w-0 items-center gap-2 max-sm:gap-3 [&_svg]:size-3.5 [&_svg]:shrink-0 max-sm:[&_svg]:size-5">
            {icon}
            <span className="truncate font-medium text-foreground">{label}</span>
            {hint && <span className="truncate text-[11px] text-muted-foreground max-sm:text-xs">{hint}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1 max-sm:gap-2">
            {badge}
            <ChevronRight className="size-3.5 text-muted-foreground max-sm:size-5"/>
        </span>
    </button>
);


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
    onClose?: () => void;
    trailing?: ReactNode;
} & (
    | { label: string; onBack: () => void; dotColor?: string; children?: never }
    | { children: ReactNode; label?: never; onBack?: never; dotColor?: never }
    );


export const FilterPanelHeader = ({ label, dotColor, onBack, onClose, trailing, children }: FilterPanelHeaderProps) => (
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
        {onClose ?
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
            : trailing
        }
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
