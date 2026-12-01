import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {useId, useRef, useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Badge} from "@/lib/client/components/ui/badge";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {formatNumber} from "@/lib/utils/formatting/number";
import {Separator} from "@/lib/client/components/ui/separator";
import type {AdminBookMergeItem} from "@/lib/types/admin.types";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import type {AdminBookCurationSearch} from "@/lib/schemas/admin.schema";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {useSearchNavigate} from "@/lib/client/hooks/use-search-navigate";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {MediaReleaseDate} from "@/lib/client/components/media/base/MediaReleaseDate";
import {ToggleGroup, ToggleGroupItem} from "@/lib/client/components/ui/toggle-group";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import {BookMergeList} from "@/lib/client/components/admin/book-curation/BookMergeList";
import {AuthorCurationView} from "@/lib/client/components/admin/book-curation/AuthorCurationView";
import {CoverSuggestionsView} from "@/lib/client/components/admin/book-curation/CoverSuggestionsView";
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {AlertTriangle, BookOpen, GitMerge, Image, Pencil, RefreshCw, SearchX, Target, Users, X} from "lucide-react";
import {adminBookMergePreviewOptions, type AdminBookCurationData} from "@/lib/client/react-query/query-options/admin.options";
import {
    useAdminDismissBookCurationSuggestionMutation,
    useAdminMergeBooksMutation,
} from "@/lib/client/react-query/query-mutations/admin.mutations";


const searchFields = {
    catalog: { label: "Search catalog books", placeholder: "Title, author, publisher, or #id…" },
    "book-merges": { label: "Filter book merge suggestions", placeholder: "Title, author, reason, or #id…" },
};


interface BookCurationDirectoryProps {
    isRefreshing: boolean;
    isRefreshError: boolean;
    data: AdminBookCurationData;
    filters: AdminBookCurationSearch;
    onRefresh: () => Promise<unknown>;
}


export function BookCurationDirectory({ data, filters, isRefreshing, isRefreshError, onRefresh }: BookCurationDirectoryProps) {
    const fieldId = useId();
    const confirm = useConfirm();
    const mergePlanRef = useRef<HTMLDivElement>(null);
    const dismissMutation = useAdminDismissBookCurationSuggestionMutation();
    const [sourceBooks, setSourceBooks] = useState<AdminBookMergeItem[]>([]);
    const [targetBook, setTargetBook] = useState<AdminBookMergeItem | null>(null);
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(filters, { resetScroll: false });

    const sourceBookIds = sourceBooks.map(book => book.id);
    const isPastLastPage = data.total > 0 && data.page > data.pages;

    const hasMergePlan = targetBook !== null || sourceBooks.length > 0;
    const canPreview = targetBook !== null && sourceBookIds.length > 0;
    const isBookMergeView = data.kind === "book-merges" || data.kind === "catalog";

    const previewQuery = useQuery({
        ...adminBookMergePreviewOptions(targetBook?.id ?? 0, sourceBookIds),
        enabled: canPreview && isBookMergeView,
    });

    const mergeMutation = useAdminMergeBooksMutation(({ targetBookId, movedListEntries }) => {
        setSourceBooks([]);
        setTargetBook(prev => prev?.id === targetBookId
            ? { ...prev, usersCount: prev.usersCount + movedListEntries }
            : prev);
    });

    const handleSelectTarget = (book: AdminBookMergeItem) => {
        if (targetBook?.id === book.id) {
            setTargetBook(null);
            return;
        }
        if (sourceBookIds.includes(book.id)) {
            setSourceBooks(prev => {
                const remaining = prev.filter(item => item.id !== book.id);
                return targetBook ? [...remaining, targetBook] : remaining;
            });
        }
        setTargetBook(book);
    };

    const handleToggleSource = (book: AdminBookMergeItem) => {
        if (targetBook?.id === book.id) {
            setTargetBook(null);
        }
        setSourceBooks(prev => prev.some(item => item.id === book.id)
            ? prev.filter(item => item.id !== book.id)
            : [...prev, book]);
    };

    const handleMerge = async () => {
        if (!targetBook || sourceBooks.length === 0) return;

        const overlapCount = previewQuery.data?.overlappingUsers.length ?? 0;
        const overlapNote = overlapCount > 0
            ? ` ${overlapCount} ${overlapCount === 1 ? "user has" : "users have"} overlapping entries; their richest / most recently updated entry will be kept.`
            : "";

        const approved = await confirm({
            variant: "destructive",
            title: `Merge into "${targetBook.name}"?`,
            confirmLabel: `Merge ${sourceBooks.length} ${sourceBooks.length === 1 ? "book" : "books"}`,
            description: `${sourceBooks.length} duplicate ${sourceBooks.length === 1 ? "book" : "books"} 
            will be deleted and all user entries, tags, activity, and collections will move to #${targetBook.id}. 
            Users keep their personal edition details.${overlapNote}`,
        });

        if (!approved) return;

        mergeMutation.mutate({ data: { sourceBookIds, targetBookId: targetBook.id } });
    };

    const listProps = {
        sourceBookIds,
        targetBookId: targetBook?.id,
        disabled: mergeMutation.isPending,
        onSelectTarget: handleSelectTarget,
        onToggleSource: handleToggleSource,
    };

    const emptyMessages = {
        "book-merges": filters.search
            ? "No book merge suggestions match your search."
            : "No pending book merge suggestions. Run your MCP curation prompt to inspect catalog books.",
        catalog: filters.search
            ? "No books match your search. Try another title, author, publisher, or ID."
            : "No books found in the catalog.",
    };

    return (
        <section className="mt-4 mb-6 flex min-w-0 flex-col gap-5" aria-label="Book curation inbox">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                    size="sm"
                    variant="outline"
                    className="flex-wrap"
                    aria-label="Book curation queues"
                    value={[filters.view]}
                    onValueChange={values => {
                        const [view] = values as AdminBookCurationSearch["view"][];
                        if (view) void updateFilters({ view, search: undefined, page: 1 });
                    }}
                >
                    <ToggleGroupItem value="book-merges" className="gap-1.5">
                        <GitMerge className="size-3.5"/>
                        Book merges
                        {data.pendingBookMergesCount > 0 &&
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                {formatNumber(data.pendingBookMergesCount)}
                            </Badge>
                        }
                    </ToggleGroupItem>
                    <ToggleGroupItem value="author-merges" className="gap-1.5">
                        <Users className="size-3.5"/>
                        Author merges
                        {data.pendingAuthorMergesCount > 0 &&
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                {formatNumber(data.pendingAuthorMergesCount)}
                            </Badge>
                        }
                    </ToggleGroupItem>
                    <ToggleGroupItem value="covers" className="gap-1.5">
                        <Image className="size-3.5"/>
                        Covers
                        {data.pendingCoversCount > 0 &&
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                                {formatNumber(data.pendingCoversCount)}
                            </Badge>
                        }
                    </ToggleGroupItem>
                    <ToggleGroupItem value="catalog">
                        All books
                    </ToggleGroupItem>
                </ToggleGroup>
                <LoadingButton
                    size="sm"
                    variant="outline"
                    isLoading={isRefreshing}
                    icon={<RefreshCw data-icon="inline-start"/>}
                    onClick={() => {
                        void onRefresh();
                    }}
                >
                    Refresh list
                </LoadingButton>
            </div>

            <p className="text-xs text-muted-foreground">
                {formatNumber(data.reviewProgress.reviewedBooks)} / {formatNumber(data.reviewProgress.totalBooks)} catalog books reviewed
                {data.reviewProgress.dismissedSuggestions > 0 &&
                    <>{" · "}{formatNumber(data.reviewProgress.dismissedSuggestions)} dismissed</>
                }
            </p>

            {isRefreshError &&
                <InlineErrorContainer>
                    Data could not be refreshed. Showing the last loaded results.
                </InlineErrorContainer>
            }

            {data.kind === "author-merges" ?
                <AuthorCurationView
                    page={data.page}
                    pages={data.pages}
                    total={data.total}
                    items={data.items}
                    search={filters.search}
                    localSearch={localSearch}
                    onSearchChange={handleInputChange}
                    matchingAuthors={data.matchingAuthors}
                    onPageChange={page => updateFilters({ page })}
                />
                : data.kind === "covers" ?
                    <CoverSuggestionsView
                        page={data.page}
                        pages={data.pages}
                        total={data.total}
                        items={data.items}
                        search={filters.search}
                        localSearch={localSearch}
                        onSearchChange={handleInputChange}
                        onPageChange={page => updateFilters({ page })}
                    />
                    :
                    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                        <div className="flex min-w-0 flex-col gap-4">
                            <Field>
                                <FieldLabel htmlFor={`${fieldId}-search`}>
                                    {searchFields[data.kind].label}
                                </FieldLabel>
                                <SearchInput
                                    value={localSearch}
                                    id={`${fieldId}-search`}
                                    onChange={handleInputChange}
                                    placeholder={searchFields[data.kind].placeholder}
                                />
                            </Field>

                            {data.items.length === 0 ?
                                <div className="flex flex-col items-center gap-4 rounded-lg border py-12">
                                    <EmptyState
                                        icon={filters.search ? SearchX : BookOpen}
                                        message={isPastLastPage ? "This page is empty." : emptyMessages[data.kind]}
                                    />
                                    {isPastLastPage &&
                                        <Button variant="outline" onClick={() => updateFilters({ page: data.pages })}>
                                            Go to last page
                                        </Button>
                                    }
                                </div>
                                : data.kind === "book-merges" ?
                                    data.items.map(suggestion => {
                                        const [suggested, ...duplicates] = suggestion.books;
                                        const isDismissing = dismissMutation.isPending && dismissMutation.variables?.data.suggestionId === suggestion.id;

                                        const isStaged = suggestion.books.some(book => book.id === targetBook?.id)
                                            && sourceBooks.length === duplicates.length
                                            && sourceBooks.every(book => suggestion.books.some(item => item.id === book.id));

                                        return (
                                            <section key={suggestion.id} className="min-w-0 rounded-lg border bg-card">
                                                <div className="flex flex-wrap items-start justify-between gap-2 border-b bg-muted/30 px-3 py-2.5">
                                                    <div className="min-w-0 flex-1 space-y-1">
                                                        <h2 className="text-sm font-semibold wrap-anywhere">
                                                            {suggested.name}
                                                        </h2>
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
                                                            onClick={() => {
                                                                setTargetBook(suggested);
                                                                setSourceBooks(duplicates);
                                                                mergePlanRef.current?.focus();
                                                            }}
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
                                                <BookMergeList
                                                    {...listProps}
                                                    label={suggested.name}
                                                    books={suggestion.books}
                                                    suggestedBookId={suggestion.targetBookId}
                                                />
                                            </section>
                                        );
                                    })
                                    :
                                    <div className="rounded-lg border bg-card">
                                        <BookMergeList
                                            {...listProps}
                                            books={data.items}
                                            label="Catalog books"
                                        />
                                    </div>
                            }

                            <Pagination
                                totalPages={data.pages}
                                currentPage={data.page}
                                onChangePage={page => updateFilters({ page })}
                            />
                        </div>

                        <Card role="region" tabIndex={-1} ref={mergePlanRef} className="min-w-0 scroll-mt-16 lg:sticky lg:top-16">
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                    <GitMerge className="size-4"/>
                                    Merge Plan
                                </CardTitle>
                                <CardDescription>
                                    Choose one Work to keep and one or more duplicate books to merge into it.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="flex flex-col gap-4">
                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                        Work To Keep
                                        {targetBook &&
                                            <Button
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                                disabled={mergeMutation.isPending}
                                                onClick={() => setTargetBook(null)}
                                            >
                                                Clear
                                            </Button>
                                        }
                                    </div>
                                    {targetBook ?
                                        <div className="flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
                                            <img
                                                alt={targetBook.name}
                                                src={targetBook.imageCover}
                                                className="h-16 w-11 shrink-0 rounded border object-cover"
                                            />
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <p className="text-sm font-medium leading-snug wrap-anywhere">
                                                    {targetBook.name}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    #{targetBook.id} · {formatNumber(targetBook.pages)} p.
                                                    {targetBook.releaseDate && <>{" · "}<MediaReleaseDate date={targetBook.releaseDate} precision="year"/></>}
                                                    {" · "}{formatNumber(targetBook.usersCount)} {targetBook.usersCount === 1 ? "user" : "users"}
                                                </p>
                                                <Link
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    to="/details/edit/$mediaType/$mediaId"
                                                    params={{ mediaType: MediaType.BOOKS, mediaId: targetBook.id }}
                                                    className={buttonVariants({ variant: "outline", size: "xs", className: "mt-1" })}
                                                >
                                                    <Pencil className="size-3"/>
                                                    Edit Work metadata
                                                </Link>
                                            </div>
                                        </div>
                                        :
                                        <div className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                                            Pick a target book from the catalog.
                                        </div>
                                    }
                                </div>

                                <Separator/>

                                <div className="flex flex-col gap-2">
                                    <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                        <span>
                                            Duplicates to merge ({sourceBooks.length})
                                        </span>
                                        {sourceBooks.length > 0 &&
                                            <Button
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                                disabled={mergeMutation.isPending}
                                                onClick={() => setSourceBooks([])}
                                            >
                                                Clear all
                                            </Button>
                                        }
                                    </div>
                                    {sourceBooks.length > 0 ?
                                        <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto scrollbar-thin">
                                            {sourceBooks.map(book =>
                                                <li key={book.id} className="flex items-center gap-2.5 rounded-lg border bg-muted/30 p-2">
                                                    <img
                                                        alt={book.name}
                                                        src={book.imageCover}
                                                        className="h-12 w-8 shrink-0 rounded border object-cover"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                        <p className="truncate text-xs font-medium">
                                                            {book.name}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            #{book.id} · {formatNumber(book.pages)} p.
                                                            {book.releaseDate && <>{" · "}<MediaReleaseDate date={book.releaseDate} precision="year"/></>}
                                                            {" · "}{formatNumber(book.usersCount)} {book.usersCount === 1 ? "user" : "users"}
                                                        </p>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        size="icon-xs"
                                                        variant="ghost"
                                                        title="Set as Work"
                                                        disabled={mergeMutation.isPending}
                                                        onClick={() => handleSelectTarget(book)}
                                                    >
                                                        <Target className="size-3.5"/>
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="icon-xs"
                                                        variant="ghost"
                                                        title="Remove from merge"
                                                        disabled={mergeMutation.isPending}
                                                        onClick={() => handleToggleSource(book)}
                                                    >
                                                        <X className="size-3.5"/>
                                                    </Button>
                                                </li>
                                            )}
                                        </ul>
                                        :
                                        <div className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                                            Select one or more duplicate books to merge into the Work.
                                        </div>
                                    }
                                </div>

                                {canPreview &&
                                    <>
                                        <Separator/>
                                        <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
                                            <p className="font-medium">
                                                Merge impact
                                            </p>
                                            {previewQuery.isPending || previewQuery.isFetching ?
                                                <p className="text-muted-foreground">
                                                    Calculating impact...
                                                </p>
                                                : previewQuery.isError ?
                                                    <p className="text-destructive">
                                                        Could not load merge preview.
                                                    </p>
                                                    :
                                                    <>
                                                        <div className="grid grid-cols-3 gap-2 text-center">
                                                            <div className="rounded border bg-background p-2">
                                                                <div className="text-base font-semibold">
                                                                    {previewQuery.data.movedListEntries}
                                                                </div>
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    User entries
                                                                </div>
                                                            </div>
                                                            <div className="rounded border bg-background p-2">
                                                                <div className="text-base font-semibold">
                                                                    {previewQuery.data.movedCollectionItems}
                                                                </div>
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    Collections
                                                                </div>
                                                            </div>
                                                            <div className="rounded border bg-background p-2">
                                                                <div className="text-base font-semibold">
                                                                    {previewQuery.data.movedActivities + previewQuery.data.mergedActivities}
                                                                </div>
                                                                <div className="text-[11px] text-muted-foreground">
                                                                    Monthly activity
                                                                </div>
                                                                {(previewQuery.data.movedActivities > 0 || previewQuery.data.mergedActivities > 0) &&
                                                                    <div className="mt-0.5 text-[10px] text-muted-foreground">
                                                                        {previewQuery.data.mergedActivities > 0
                                                                            ? `${previewQuery.data.movedActivities} re-pointed · ${previewQuery.data.mergedActivities} combined`
                                                                            : "re-pointed only"}
                                                                    </div>
                                                                }
                                                            </div>
                                                        </div>
                                                        {previewQuery.data.overlappingUsers.length > 0 &&
                                                            <div className="mt-1 flex items-start gap-2 rounded-md border border-warning/40
                                                            bg-warning/10 p-2.5 text-warning-foreground">
                                                                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning"/>
                                                                <div className="space-y-1">
                                                                    <p className="font-medium">
                                                                        {previewQuery.data.overlappingUsers.length} overlapping{" "}
                                                                        {previewQuery.data.overlappingUsers.length === 1 ? "user" : "users"}
                                                                    </p>
                                                                    <p className="text-[11px] text-muted-foreground">
                                                                        Already in multiple selected books{" "}
                                                                        ({previewQuery.data.overlappingUsers.map(u => u.name).join(", ")}).
                                                                        Their entry with the most data (or latest update) will be kept and duplicates removed.
                                                                    </p>
                                                                </div>
                                                            </div>
                                                        }
                                                        <p className="text-[11px] text-muted-foreground">
                                                            Moved users keep their own edition title, cover, pages, publisher, date, and language.
                                                        </p>
                                                    </>
                                            }
                                        </div>
                                    </>
                                }

                                <LoadingButton
                                    className="w-full"
                                    variant="destructive"
                                    onClick={handleMerge}
                                    isLoading={mergeMutation.isPending}
                                    icon={<GitMerge data-icon="inline-start"/>}
                                    disabled={!canPreview || previewQuery.isPending || previewQuery.isFetching || previewQuery.isError}
                                >
                                    {canPreview
                                        ? `Merge ${sourceBooks.length} ${sourceBooks.length === 1 ? "book" : "books"} into #${targetBook.id}`
                                        : "Select target & duplicates"}
                                </LoadingButton>
                            </CardContent>
                        </Card>
                    </div>
            }
        </section>
    );
}
