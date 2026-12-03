import type {ReactNode, Ref} from "react";
import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {cn} from "@/lib/utils/classnames";
import {Badge} from "@/lib/client/components/ui/badge";
import {Button} from "@/lib/client/components/ui/button";
import {Separator} from "@/lib/client/components/ui/separator";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {ExternalLink, GitMerge, type LucideIcon, Target, X} from "lucide-react";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";


export const getMergeRowClassName = (isTarget: boolean, isSource: boolean) => cn("transition-colors", {
    "bg-primary/5": isTarget,
    "bg-destructive/5": isSource,
});


interface BookTitleLinkProps {
    bookId: number;
    name: string;
    className?: string;
}


export function BookTitleLink({ bookId, name, className }: BookTitleLinkProps) {
    return (
        <div className="flex items-center gap-1.5">
            <span className={cn("font-semibold leading-snug wrap-anywhere", className)}>
                {name}
            </span>
            <Link
                target="_blank"
                rel="noreferrer"
                aria-label={`Open ${name}`}
                to="/details/$mediaType/$mediaId"
                params={{ mediaType: MediaType.BOOKS, mediaId: bookId }}
                className="shrink-0 text-muted-foreground hover:text-foreground"
            >
                <ExternalLink className="size-3.5"/>
            </Link>
        </div>
    );
}


interface CurationEmptyStateProps {
    icon: LucideIcon;
    message: string;
    isPastLastPage: boolean;
    onGoToLastPage: () => void;
}


export function CurationEmptyState({ icon, message, isPastLastPage, onGoToLastPage }: CurationEmptyStateProps) {
    return (
        <div className="flex flex-col items-center gap-4 rounded-lg border py-12">
            <EmptyState
                icon={icon}
                message={isPastLastPage ? "This page is empty." : message}
            />
            {isPastLastPage &&
                <Button variant="outline" onClick={onGoToLastPage}>
                    Go to last page
                </Button>
            }
        </div>
    );
}


interface MergeSuggestionCardProps {
    title: string;
    badge?: string;
    subtitle?: string;
    reason?: string | null;
    isStaged: boolean;
    disabled: boolean;
    isDismissing: boolean;
    hasMergePlan: boolean;
    onStage: () => void;
    onDismiss: () => void;
    children: ReactNode;
}


export function MergeSuggestionCard({
    title,
    badge,
    subtitle,
    reason,
    isStaged,
    disabled,
    isDismissing,
    hasMergePlan,
    onStage,
    onDismiss,
    children,
}: MergeSuggestionCardProps) {
    return (
        <section className="min-w-0 rounded-lg border bg-card">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b bg-muted/30 px-3 py-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold wrap-anywhere">
                            {title}
                        </h2>
                        {badge &&
                            <Badge variant="outline">
                                {badge}
                            </Badge>
                        }
                    </div>
                    {subtitle &&
                        <p className="text-xs text-muted-foreground">
                            {subtitle}
                        </p>
                    }
                    {reason &&
                        <p className="text-xs text-muted-foreground wrap-anywhere">
                            {reason}
                        </p>
                    }
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <LoadingButton
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        isLoading={isDismissing}
                        icon={<X data-icon="inline-start"/>}
                        onClick={onDismiss}
                    >
                        Dismiss
                    </LoadingButton>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={isStaged || disabled}
                        onClick={onStage}
                    >
                        <GitMerge data-icon="inline-start"/>
                        {isStaged
                            ? "Group staged"
                            : hasMergePlan
                                ? "Replace merge plan"
                                : "Stage group"
                        }
                    </Button>
                </div>
            </div>
            {children}
        </section>
    );
}


interface MergeRowActionsProps {
    isTarget: boolean;
    isSource: boolean;
    disabled: boolean;
    onSelectTarget: () => void;
    onToggleSource: () => void;
}


export function MergeRowActions({ isTarget, isSource, disabled, onSelectTarget, onToggleSource }: MergeRowActionsProps) {
    return (
        <>
            <Button
                size="xs"
                type="button"
                disabled={disabled}
                aria-pressed={isTarget}
                onClick={onSelectTarget}
                variant={isTarget ? "default" : "outline"}
            >
                <Target data-icon="inline-start"/>
                {isTarget ? "Target" : "Keep"}
            </Button>
            <Button
                size="xs"
                type="button"
                disabled={disabled}
                aria-pressed={isSource}
                onClick={onToggleSource}
                variant={isSource ? "destructive" : "outline"}
            >
                <GitMerge data-icon="inline-start"/>
                {isSource ? "Selected" : "Merge"}
            </Button>
        </>
    );
}


interface MergePlanSourceActionsProps {
    disabled: boolean;
    promoteTitle: string;
    removeTitle: string;
    onPromote: () => void;
    onRemove: () => void;
}


export function MergePlanSourceActions({ disabled, promoteTitle, removeTitle, onPromote, onRemove }: MergePlanSourceActionsProps) {
    return (
        <>
            <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                disabled={disabled}
                title={promoteTitle}
                onClick={onPromote}
            >
                <Target className="size-3.5"/>
            </Button>
            <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                disabled={disabled}
                title={removeTitle}
                onClick={onRemove}
            >
                <X className="size-3.5"/>
            </Button>
        </>
    );
}


interface MergePlanCardProps {
    ref?: Ref<HTMLDivElement>;
    title: string;
    description: string;
    targetLabel: ReactNode;
    canClearTarget: boolean;
    onClearTarget: () => void;
    targetSlot: ReactNode;
    sourcesLabel: string;
    sourcesCount: number;
    onClearSources: () => void;
    sourcesSlot: ReactNode;
    extraSlot?: ReactNode;
    submitLabel: string;
    canSubmit: boolean;
    isSubmitting: boolean;
    onSubmit: () => void;
}


export function MergePlanCard({
    ref,
    title,
    description,
    targetLabel,
    canClearTarget,
    onClearTarget,
    targetSlot,
    sourcesLabel,
    sourcesCount,
    onClearSources,
    sourcesSlot,
    extraSlot,
    submitLabel,
    canSubmit,
    isSubmitting,
    onSubmit,
}: MergePlanCardProps) {
    return (
        <Card role="region" tabIndex={-1} ref={ref} className="min-w-0 scroll-mt-16 lg:sticky lg:top-16">
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <GitMerge className="size-4"/>
                    {title}
                </CardTitle>
                <CardDescription>
                    {description}
                </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {targetLabel}
                        {canClearTarget &&
                            <Button
                                size="xs"
                                type="button"
                                variant="ghost"
                                disabled={isSubmitting}
                                onClick={onClearTarget}
                            >
                                Clear
                            </Button>
                        }
                    </div>
                    {targetSlot}
                </div>

                <Separator/>

                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <span>
                            {sourcesLabel} ({sourcesCount})
                        </span>
                        {sourcesCount > 0 &&
                            <Button
                                size="xs"
                                type="button"
                                variant="ghost"
                                disabled={isSubmitting}
                                onClick={onClearSources}
                            >
                                Clear all
                            </Button>
                        }
                    </div>
                    {sourcesSlot}
                </div>

                {extraSlot}

                <LoadingButton
                    className="w-full"
                    variant="destructive"
                    onClick={onSubmit}
                    disabled={!canSubmit}
                    isLoading={isSubmitting}
                    icon={<GitMerge data-icon="inline-start"/>}
                >
                    {submitLabel}
                </LoadingButton>
            </CardContent>
        </Card>
    );
}
