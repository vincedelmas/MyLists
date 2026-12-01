import {useId, useState} from "react";
import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatNumber} from "@/lib/utils/formatting/number";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import type {AdminBookCoverSuggestion} from "@/lib/types/admin.types";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {MediaReleaseDate} from "@/lib/client/components/media/base/MediaReleaseDate";
import {Check, ExternalLink, Image, ImageOff, SearchX, Users, X} from "lucide-react";
import {
    useAdminApproveBookCoverSuggestionMutation,
    useAdminDismissBookCurationSuggestionMutation,
} from "@/lib/client/react-query/query-mutations/admin.mutations";


interface CoverSuggestionsViewProps {
    page: number;
    pages: number;
    total: number;
    search?: string;
    localSearch: string;
    items: AdminBookCoverSuggestion[];
    onPageChange: (page: number) => void;
    onSearchChange: (ev: React.ChangeEvent<HTMLInputElement>) => void;
}


export function CoverSuggestionsView({
    page,
    pages,
    total,
    search,
    localSearch,
    items,
    onPageChange,
    onSearchChange,
}: CoverSuggestionsViewProps) {
    const fieldId = useId();
    const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());
    const approveMutation = useAdminApproveBookCoverSuggestionMutation();
    const dismissMutation = useAdminDismissBookCurationSuggestionMutation();

    const isPastLastPage = total > 0 && page > pages;
    const isAnyPending = approveMutation.isPending || dismissMutation.isPending;

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <Field>
                <FieldLabel htmlFor={`${fieldId}-search`}>
                    Filter cover suggestions
                </FieldLabel>
                <SearchInput
                    value={localSearch}
                    id={`${fieldId}-search`}
                    onChange={onSearchChange}
                    placeholder="Title, author, publisher, reason, or #id…"
                />
            </Field>

            {items.length === 0 ?
                <div className="flex flex-col items-center gap-4 rounded-lg border py-12">
                    <EmptyState
                        icon={search ? SearchX : Image}
                        message={isPastLastPage
                            ? "This page is empty."
                            : search
                                ? "No cover suggestions match your search."
                                : "No pending cover suggestions. Run your MCP curation prompt to find missing book covers."
                        }
                    />
                    {isPastLastPage &&
                        <Button variant="outline" onClick={() => onPageChange(pages)}>
                            Go to last page
                        </Button>
                    }
                </div>
                :
                <div className="grid min-w-0 gap-4 md:grid-cols-2">
                    {items.map(suggestion => {
                        const { book } = suggestion;
                        const isApproving = approveMutation.isPending && approveMutation.variables?.data.suggestionId === suggestion.id;
                        const isDismissing = dismissMutation.isPending && dismissMutation.variables?.data.suggestionId === suggestion.id;
                        const imageFailed = failedImages.has(suggestion.id);

                        return (
                            <article key={suggestion.id} className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border bg-card p-4">
                                <div className="flex min-w-0 items-start gap-4">
                                    <div className="relative flex aspect-2/3 w-26 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                                        {imageFailed ?
                                            <div className="flex flex-col items-center gap-1 p-2 text-center text-[11px] text-muted-foreground">
                                                <ImageOff className="size-5"/>
                                                <span>Preview unavailable</span>
                                            </div>
                                            :
                                            <img
                                                loading="lazy"
                                                src={suggestion.imageUrl}
                                                referrerPolicy="no-referrer"
                                                alt={`Proposed cover for ${book.name}`}
                                                className="size-full object-cover"
                                                onError={() => setFailedImages(prev => new Set(prev).add(suggestion.id))}
                                            />
                                        }
                                    </div>

                                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <h2 className="text-sm font-semibold leading-snug wrap-anywhere">
                                                        {book.name}
                                                    </h2>
                                                    <Link
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        aria-label={`Open ${book.name}`}
                                                        to="/details/$mediaType/$mediaId"
                                                        params={{ mediaType: MediaType.BOOKS, mediaId: book.id }}
                                                        className="shrink-0 text-muted-foreground hover:text-foreground"
                                                    >
                                                        <ExternalLink className="size-3.5"/>
                                                    </Link>
                                                </div>
                                                {book.authors &&
                                                    <p className="text-xs text-muted-foreground wrap-anywhere">
                                                        {book.authors}
                                                    </p>
                                                }
                                            </div>
                                            <Badge variant="secondary" className="shrink-0 gap-1 text-[11px]">
                                                <Users className="size-3"/>
                                                {formatNumber(book.usersCount)}
                                            </Badge>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                            <span>#{book.id}</span>
                                            <span>·</span>
                                            <span>{formatNumber(book.pages)} p.</span>
                                            {book.releaseDate &&
                                                <>
                                                    <span>·</span>
                                                    <MediaReleaseDate date={book.releaseDate} precision="year"/>
                                                </>
                                            }
                                            {book.publishers &&
                                                <>
                                                    <span>·</span>
                                                    <span className="wrap-anywhere">{book.publishers}</span>
                                                </>
                                            }
                                        </div>

                                        {suggestion.reason &&
                                            <p className="text-xs text-muted-foreground wrap-anywhere">
                                                {suggestion.reason}
                                            </p>
                                        }

                                        <a
                                            target="_blank"
                                            rel="noreferrer"
                                            href={suggestion.imageUrl}
                                            className="truncate text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                        >
                                            {suggestion.imageUrl}
                                        </a>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                                    <Link
                                        to="/admin/missing-covers"
                                        search={{ mediaType: MediaType.BOOKS, search: book.name, page: 1 }}
                                        className={buttonVariants({ variant: "ghost", size: "sm" })}
                                    >
                                        Pick manually
                                    </Link>
                                    <div className="flex items-center gap-1.5">
                                        <LoadingButton
                                            size="sm"
                                            variant="ghost"
                                            disabled={isAnyPending}
                                            isLoading={isDismissing}
                                            icon={<X data-icon="inline-start"/>}
                                            onClick={() => dismissMutation.mutate({ data: { suggestionId: suggestion.id } })}
                                        >
                                            Dismiss
                                        </LoadingButton>
                                        <LoadingButton
                                            size="sm"
                                            disabled={isAnyPending}
                                            isLoading={isApproving}
                                            icon={<Check data-icon="inline-start"/>}
                                            onClick={() => approveMutation.mutate({ data: { suggestionId: suggestion.id } })}
                                        >
                                            Approve cover
                                        </LoadingButton>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            }

            <Pagination
                totalPages={pages}
                currentPage={page}
                onChangePage={onPageChange}
            />
        </div>
    );
}
