import {cn} from "@/lib/utils/classnames";
import {SearchX, Users} from "lucide-react";
import {ChangeEvent, useId, useRef, useState} from "react";
import {Badge} from "@/lib/client/components/ui/badge";
import {Input} from "@/lib/client/components/ui/input";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {formatNumber} from "@/lib/utils/formatting/number";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import type {AdminAuthorMergeSuggestion, AdminAuthorVariant} from "@/lib/types/admin.types";
import {
    useAdminDismissBookCurationSuggestionMutation,
    useAdminMergeAuthorsMutation,
} from "@/lib/client/react-query/query-mutations/admin.mutations";
import {
    CurationEmptyState,
    getMergeRowClassName,
    MergePlanCard,
    MergePlanSourceActions,
    MergeRowActions,
    MergeSuggestionCard,
} from "@/lib/client/components/admin/book-curation/MergePrimitives";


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
            ? { name: suggestion.targetName, bookCount: suggestion.targetBookCount }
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

    const renderVariantRow = (variant: AdminAuthorVariant, isSuggested = false) => {
        const isTarget = trimmedTarget === variant.name;
        const isSource = sourceNames.includes(variant.name);

        return (
            <li
                key={variant.name}
                className={cn("flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm", getMergeRowClassName(isTarget, isSource))}
            >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    <span className="min-w-0 truncate font-medium">
                        {variant.name}
                    </span>
                    <Badge variant="secondary" className="shrink-0">
                        {formatNumber(variant.bookCount)} {variant.bookCount === 1 ? "book" : "books"}
                    </Badge>
                    {isSuggested &&
                        <Badge variant="outline" className="shrink-0">
                            Suggested
                        </Badge>
                    }
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                    <MergeRowActions
                        isTarget={isTarget}
                        isSource={isSource}
                        disabled={mergeMutation.isPending}
                        onSelectTarget={() => handleSelectTarget(variant)}
                        onToggleSource={() => handleToggleSource(variant)}
                    />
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
                        <CurationEmptyState
                            icon={search ? SearchX : Users}
                            isPastLastPage={isPastLastPage}
                            onGoToLastPage={() => onPageChange(pages)}
                            message={search
                                ? "No author merge suggestions match your search."
                                : "No pending author merge suggestions. Run your MCP curation prompt to inspect book authors."
                            }
                        />
                    :
                    items.map(suggestion => {
                        const isDismissing = dismissMutation.isPending && dismissMutation.variables?.data.suggestionId === suggestion.id;
                        const isStaged = trimmedTarget === suggestion.targetName
                            && sourceNames.length === suggestion.sources.length
                            && suggestion.sources.every(source => sourceNames.includes(source.name));

                        const variants: AdminAuthorVariant[] = suggestion.targetBookCount > 0
                            ? [{ name: suggestion.targetName, bookCount: suggestion.targetBookCount }, ...suggestion.sources]
                            : suggestion.sources;
                        const totalBooks = variants.reduce((sum, variant) => sum + variant.bookCount, 0);

                        return (
                            <MergeSuggestionCard
                                key={suggestion.id}
                                isStaged={isStaged}
                                hasMergePlan={hasPlan}
                                reason={suggestion.reason}
                                isDismissing={isDismissing}
                                title={suggestion.targetName}
                                onStage={() => handleStageSuggestion(suggestion)}
                                disabled={mergeMutation.isPending || dismissMutation.isPending}
                                badge={suggestion.targetBookCount === 0 ? "New canonical name" : undefined}
                                onDismiss={() => dismissMutation.mutate({ data: { suggestionId: suggestion.id } })}
                                subtitle={`${formatNumber(variants.length)} ${variants.length === 1 ? "variant" : "variants"} · ${formatNumber(totalBooks)} ${totalBooks === 1 ? "book" : "books"}`}
                            >
                                <ul className="divide-y" aria-label={`Author variants for ${suggestion.targetName}`}>
                                    {variants.map(variant => renderVariantRow(variant, suggestion.targetBookCount > 0 && variant.name === suggestion.targetName))}
                                </ul>
                            </MergeSuggestionCard>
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
                            {matchingAuthors.map(variant => renderVariantRow(variant))}
                        </ul>
                    </section>
                }
            </div>

            <MergePlanCard
                ref={mergePlanRef}
                canSubmit={canMerge}
                onSubmit={handleMerge}
                title="Author Merge Plan"
                sourcesLabel="Variants to merge"
                canClearTarget={Boolean(targetName)}
                sourcesCount={sourceVariants.length}
                isSubmitting={mergeMutation.isPending}
                onClearSources={() => setSourceVariants([])}
                description="Pick or edit a canonical author name and select duplicate variants to replace with it."
                onClearTarget={() => {
                    setTargetName("");
                    setTargetVariant(null);
                }}
                targetLabel={
                    <label htmlFor={`${fieldId}-canonical`}>
                        Canonical author name
                    </label>
                }
                targetSlot={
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
                }
                sourcesSlot={
                    sourceVariants.length > 0 ?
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
                                    <MergePlanSourceActions
                                        removeTitle="Remove variant"
                                        disabled={mergeMutation.isPending}
                                        promoteTitle="Use as canonical name"
                                        onPromote={() => handleSelectTarget(variant)}
                                        onRemove={() => handleToggleSource(variant)}
                                    />
                                </li>
                            )}
                        </ul>
                        :
                        <div className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                            Stage a suggestion or select author variants to merge.
                        </div>
                }
                extraSlot={
                    trimmedTarget && sourceNames.includes(trimmedTarget) &&
                    <p className="text-xs text-destructive">
                        Canonical name cannot also be listed in the variants to merge.
                    </p>
                }
                submitLabel={canMerge
                    ? `Merge ${sourceNames.length} ${sourceNames.length === 1 ? "variant" : "variants"}`
                    : "Select canonical & variants"
                }
            />
        </div>
    );
}
