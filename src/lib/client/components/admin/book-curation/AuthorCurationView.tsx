import {Badge} from "@/lib/client/components/ui/badge";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {formatNumber} from "@/lib/utils/formatting/number";
import {ChangeEvent, useId, useRef, useState} from "react";
import {Separator} from "@/lib/client/components/ui/separator";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {GitMerge, Plus, SearchX, Target, Users, X} from "lucide-react";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import type {AdminAuthorMergeSuggestion, AdminAuthorVariant} from "@/lib/types/admin.types";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {
    useAdminDismissBookCurationSuggestionMutation,
    useAdminMergeAuthorsMutation,
} from "@/lib/client/react-query/query-mutations/admin.mutations";


interface AuthorCurationViewProps {
    page: number;
    pages: number;
    total: number;
    search?: string;
    localSearch: string;
    items: AdminAuthorMergeSuggestion[];
    onPageChange: (page: number) => void;
    matchingAuthors: AdminAuthorVariant[];
    onSearchChange: (ev: ChangeEvent<HTMLInputElement>) => void;
}


export function AuthorCurationView(props: AuthorCurationViewProps) {
    const { page, pages, total, search, items, localSearch, onPageChange, onSearchChange, matchingAuthors } = props;

    const fieldId = useId();
    const confirm = useConfirm();
    const [targetName, setTargetName] = useState("");
    const mergePlanRef = useRef<HTMLDivElement>(null);
    const dismissMutation = useAdminDismissBookCurationSuggestionMutation();
    const [sourceVariants, setSourceVariants] = useState<AdminAuthorVariant[]>([]);
    const [targetVariant, setTargetVariant] = useState<AdminAuthorVariant | null>(null);

    const mergeMutation = useAdminMergeAuthorsMutation(() => {
        setTargetName("");
        setTargetVariant(null);
        setSourceVariants([]);
    });

    const trimmedTarget = targetName.trim();
    const sourceNames = sourceVariants.map(v => v.name);

    const hasPlan = trimmedTarget.length > 0 || sourceVariants.length > 0;
    const canMerge = trimmedTarget.length > 0 && sourceNames.length > 0 && !sourceNames.includes(trimmedTarget);
    const isPastLastPage = total > 0 && page > pages;

    const handleSelectTarget = (variant: AdminAuthorVariant) => {
        if (trimmedTarget === variant.name) {
            setTargetName("");
            setTargetVariant(null);
            return;
        }

        if (sourceNames.includes(variant.name)) {
            const previousTarget = targetVariant && targetVariant.name === trimmedTarget ? targetVariant : null;
            setSourceVariants(prev => {
                const remaining = prev.filter(item => item.name !== variant.name);
                return previousTarget && !remaining.some(item => item.name === previousTarget.name)
                    ? [...remaining, previousTarget]
                    : remaining;
            });
        }

        setTargetName(variant.name);
        setTargetVariant(variant);
    };

    const handleToggleSource = (variant: AdminAuthorVariant) => {
        if (trimmedTarget === variant.name) {
            setTargetName("");
            setTargetVariant(null);
        }
        setSourceVariants(prev => prev.some(item => item.name === variant.name)
            ? prev.filter(item => item.name !== variant.name)
            : [...prev, variant]);
    };

    const handleStageSuggestion = (suggestion: AdminAuthorMergeSuggestion) => {
        setTargetName(suggestion.targetName);
        setTargetVariant(suggestion.targetBookCount > 0
            ? { name: suggestion.targetName, bookCount: suggestion.targetBookCount, sampleBooks: suggestion.targetSampleBooks }
            : null);
        setSourceVariants(suggestion.sources);
        mergePlanRef.current?.focus();
    };

    const handleMerge = async () => {
        if (!canMerge) return;

        const bookCount = sourceVariants.reduce((sum, item) => sum + item.bookCount, 0);
        const approved = await confirm({
            variant: "destructive",
            title: `Merge authors into "${trimmedTarget}"?`,
            confirmLabel: `Merge ${sourceNames.length} ${sourceNames.length === 1 ? "variant" : "variants"}`,
            description: `${sourceNames.map(name => `"${name}"`).join(", ")} will be replaced with "${trimmedTarget}" across up to ${formatNumber(bookCount)} ${bookCount === 1 ? "book" : "books"}.`,
        });

        if (!approved) return;

        mergeMutation.mutate({ data: { targetName: trimmedTarget, sourceNames } });
    };

    const renderVariantRow = (variant: AdminAuthorVariant) => {
        const isTarget = trimmedTarget === variant.name;
        const isSource = sourceNames.includes(variant.name);

        return (
            <li
                key={variant.name}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
            >
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="min-w-0 truncate font-medium">
                            {variant.name}
                        </span>
                        <Badge variant="secondary" className="shrink-0">
                            {formatNumber(variant.bookCount)} {variant.bookCount === 1 ? "book" : "books"}
                        </Badge>
                    </div>
                    {variant.sampleBooks && variant.sampleBooks.length > 0 &&
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {variant.sampleBooks.join(" · ")}
                        </p>
                    }
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                        size="xs"
                        type="button"
                        disabled={mergeMutation.isPending}
                        variant={isTarget ? "default" : "outline"}
                        onClick={() => handleSelectTarget(variant)}
                    >
                        <Target className="size-3"/>
                        {isTarget ? "Target" : "Keep"}
                    </Button>
                    <Button
                        size="xs"
                        type="button"
                        disabled={mergeMutation.isPending}
                        variant={isSource ? "secondary" : "ghost"}
                        onClick={() => handleToggleSource(variant)}
                    >
                        {isSource ? <X className="size-3"/> : <Plus className="size-3"/>}
                        {isSource ? "Selected" : "Merge"}
                    </Button>
                </div>
            </li>
        );
    };

    return (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="flex min-w-0 flex-col gap-4">
                <Field>
                    <FieldLabel htmlFor={`${fieldId}-search`}>
                        Filter author suggestions or search catalog authors
                    </FieldLabel>
                    <SearchInput
                        value={localSearch}
                        id={`${fieldId}-search`}
                        onChange={onSearchChange}
                        placeholder="Author name or reason…"
                    />
                </Field>

                {items.length === 0 ?
                    search && !isPastLastPage && matchingAuthors.length > 0 ?
                        <p className="text-xs text-muted-foreground">
                            No pending author suggestions match your search. Select from matching catalog authors below to merge manually.
                        </p>
                        :
                        <div className="flex flex-col items-center gap-4 rounded-lg border py-12">
                            <EmptyState
                                icon={search ? SearchX : Users}
                                message={isPastLastPage
                                    ? "This page is empty."
                                    : search
                                        ? "No author merge suggestions match your search."
                                        : "No pending author merge suggestions. Run your MCP curation prompt to inspect book authors."
                                }
                            />
                            {isPastLastPage &&
                                <Button variant="outline" onClick={() => onPageChange(pages)}>
                                    Go to last page
                                </Button>
                            }
                        </div>
                    :
                    items.map(suggestion => {
                        const isDismissing = dismissMutation.isPending && dismissMutation.variables?.data.suggestionId === suggestion.id;
                        const isStaged = trimmedTarget === suggestion.targetName
                            && sourceNames.length === suggestion.sources.length
                            && suggestion.sources.every(source => sourceNames.includes(source.name));

                        return (
                            <section key={suggestion.id} className="min-w-0 rounded-lg border bg-card">
                                <div className="flex flex-wrap items-start justify-between gap-2 border-b bg-muted/30 px-3 py-2.5">
                                    <div className="min-w-0 flex-1 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="text-sm font-semibold wrap-anywhere">
                                                {suggestion.targetName}
                                            </h2>
                                            <Badge variant="outline">
                                                {suggestion.targetBookCount > 0
                                                    ? `${formatNumber(suggestion.targetBookCount)} existing ${suggestion.targetBookCount === 1 ? "book" : "books"}`
                                                    : "New canonical name"
                                                }
                                            </Badge>
                                        </div>
                                        {suggestion.targetSampleBooks.length > 0 &&
                                            <p className="truncate text-xs text-muted-foreground">
                                                Target books: {suggestion.targetSampleBooks.join(" · ")}
                                            </p>
                                        }
                                        {suggestion.reason &&
                                            <p className="text-xs text-muted-foreground wrap-anywhere">
                                                {suggestion.reason}
                                            </p>
                                        }
                                    </div>
                                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                        <LoadingButton
                                            size="sm"
                                            variant="ghost"
                                            isLoading={isDismissing}
                                            icon={<X data-icon="inline-start"/>}
                                            disabled={mergeMutation.isPending || dismissMutation.isPending}
                                            onClick={() => dismissMutation.mutate({ data: { suggestionId: suggestion.id } })}
                                        >
                                            Dismiss
                                        </LoadingButton>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={isStaged || mergeMutation.isPending || isDismissing}
                                            onClick={() => handleStageSuggestion(suggestion)}
                                        >
                                            <GitMerge data-icon="inline-start"/>
                                            {isStaged
                                                ? "Group staged"
                                                : hasPlan
                                                    ? "Replace merge plan"
                                                    : "Stage group"
                                            }
                                        </Button>
                                    </div>
                                </div>
                                <ul className="divide-y" aria-label={`Variants to merge into ${suggestion.targetName}`}>
                                    {suggestion.sources.map(renderVariantRow)}
                                </ul>
                            </section>
                        );
                    })
                }

                <Pagination
                    totalPages={pages}
                    currentPage={page}
                    onChangePage={onPageChange}
                />

                {search && matchingAuthors.length > 0 &&
                    <section className="min-w-0 rounded-lg border bg-card">
                        <div className="border-b bg-muted/30 px-3 py-2">
                            <h2 className="text-sm font-semibold">
                                Matching catalog authors
                            </h2>
                            <p className="text-xs text-muted-foreground">
                                Stage any author names manually to merge aliases or spelling differences.
                            </p>
                        </div>
                        <ul className="divide-y" aria-label="Matching catalog authors">
                            {matchingAuthors.map(renderVariantRow)}
                        </ul>
                    </section>
                }
            </div>

            <Card role="region" tabIndex={-1} ref={mergePlanRef} className="min-w-0 scroll-mt-16 lg:sticky lg:top-16">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <GitMerge className="size-4"/>
                        Author Merge Plan
                    </CardTitle>
                    <CardDescription>
                        Pick or edit a canonical author name and select duplicate variants to replace with it.
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            <label htmlFor={`${fieldId}-canonical`}>
                                Canonical author name
                            </label>
                            {targetName &&
                                <Button
                                    size="xs"
                                    type="button"
                                    variant="ghost"
                                    disabled={mergeMutation.isPending}
                                    onClick={() => {
                                        setTargetName("");
                                        setTargetVariant(null);
                                    }}
                                >
                                    Clear
                                </Button>
                            }
                        </div>
                        <Input
                            id={`${fieldId}-canonical`}
                            value={targetName}
                            disabled={mergeMutation.isPending}
                            placeholder="Select an author or type canonical name…"
                            onChange={ev => {
                                const value = ev.target.value;
                                setTargetName(value);
                                if (targetVariant && value.trim() !== targetVariant.name) {
                                    setTargetVariant(null);
                                }
                            }}
                        />
                    </div>

                    <Separator/>

                    <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            <span>
                                Variants to merge ({sourceVariants.length})
                            </span>
                            {sourceVariants.length > 0 &&
                                <Button
                                    size="xs"
                                    type="button"
                                    variant="ghost"
                                    disabled={mergeMutation.isPending}
                                    onClick={() => setSourceVariants([])}
                                >
                                    Clear all
                                </Button>
                            }
                        </div>
                        {sourceVariants.length > 0 ?
                            <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto scrollbar-thin">
                                {sourceVariants.map(variant =>
                                    <li key={variant.name} className="flex items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-2">
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-xs font-medium">
                                                {variant.name}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">
                                                {formatNumber(variant.bookCount)} {variant.bookCount === 1 ? "book" : "books"}
                                            </p>
                                        </div>
                                        <Button
                                            type="button"
                                            size="icon-xs"
                                            variant="ghost"
                                            title="Use as canonical name"
                                            disabled={mergeMutation.isPending}
                                            onClick={() => handleSelectTarget(variant)}
                                        >
                                            <Target className="size-3.5"/>
                                        </Button>
                                        <Button
                                            type="button"
                                            size="icon-xs"
                                            variant="ghost"
                                            title="Remove variant"
                                            disabled={mergeMutation.isPending}
                                            onClick={() => handleToggleSource(variant)}
                                        >
                                            <X className="size-3.5"/>
                                        </Button>
                                    </li>
                                )}
                            </ul>
                            :
                            <div className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                                Stage a suggestion or select author variants to merge.
                            </div>
                        }
                    </div>

                    {trimmedTarget && sourceNames.includes(trimmedTarget) &&
                        <p className="text-xs text-destructive">
                            Canonical name cannot also be listed in the variants to merge.
                        </p>
                    }

                    <LoadingButton
                        className="w-full"
                        variant="destructive"
                        onClick={handleMerge}
                        disabled={!canMerge}
                        isLoading={mergeMutation.isPending}
                        icon={<GitMerge data-icon="inline-start"/>}
                    >
                        {canMerge
                            ? `Merge ${sourceNames.length} ${sourceNames.length === 1 ? "variant" : "variants"}`
                            : "Select canonical & variants"}
                    </LoadingButton>
                </CardContent>
            </Card>
        </div>
    );
}
