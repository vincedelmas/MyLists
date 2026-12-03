import {useId, useState} from "react";
import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatNumber} from "@/lib/utils/formatting/number";
import {buttonVariants} from "@/lib/client/components/ui/button";
import {Separator} from "@/lib/client/components/ui/separator";
import {Card, CardContent} from "@/lib/client/components/ui/card";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import type {AdminBookCoverSuggestion} from "@/lib/types/admin.types";
import {Pagination} from "@/lib/client/components/general/Pagination";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {BOOK_COVER_MIN_HEIGHT, BOOK_COVER_MIN_WIDTH} from "@/lib/utils/constants";
import {MediaReleaseDate} from "@/lib/client/components/media/base/MediaReleaseDate";
import {AlertTriangle, Check, Image, ImageOff, SearchX, Users, X} from "lucide-react";
import {BookTitleLink, CurationEmptyState} from "@/lib/client/components/admin/book-curation/MergePrimitives";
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


export function CoverSuggestionsView(props: CoverSuggestionsViewProps) {
    const { page, pages, total, search, localSearch, items, onPageChange, onSearchChange } = props;

    const fieldId = useId();
    const approveMutation = useAdminApproveBookCoverSuggestionMutation();
    const dismissMutation = useAdminDismissBookCurationSuggestionMutation();
    const [failedImages, setFailedImages] = useState<Set<number>>(() => new Set());
    const [loadedDimensions, setLoadedDimensions] = useState<Record<number, { width: number; height: number }>>({});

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
                <CurationEmptyState
                    icon={search ? SearchX : Image}
                    isPastLastPage={isPastLastPage}
                    onGoToLastPage={() => onPageChange(pages)}
                    message={search
                        ? "No cover suggestions match your search."
                        : "No pending cover suggestions. Run your MCP curation prompt to find missing book covers."
                    }
                />
                :
                <div className="flex min-w-0 flex-col gap-4">
                    {items.map(suggestion => {
                        const { book } = suggestion;

                        const natural = loadedDimensions[suggestion.id];
                        const imageFailed = failedImages.has(suggestion.id);

                        const width = suggestion.width ?? natural?.width ?? null;
                        const height = suggestion.height ?? natural?.height ?? null;

                        const isApproving = approveMutation.isPending && approveMutation.variables?.data.suggestionId === suggestion.id;
                        const isDismissing = dismissMutation.isPending && dismissMutation.variables?.data.suggestionId === suggestion.id;

                        const isLowRes = width !== null && height !== null && (width < BOOK_COVER_MIN_WIDTH || height < BOOK_COVER_MIN_HEIGHT);

                        return (
                            <Card key={suggestion.id} className="min-w-0 bg-card">
                                <CardContent className="flex min-w-0 flex-col gap-4 sm:flex-row">
                                    <div className="relative flex aspect-2/3 w-44 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted sm:w-52">
                                        {imageFailed ?
                                            <div className="flex flex-col items-center gap-1 p-3 text-center text-xs text-muted-foreground">
                                                <ImageOff className="size-6"/>
                                                <span>Preview unavailable</span>
                                            </div>
                                            :
                                            <img
                                                loading="lazy"
                                                src={suggestion.imageUrl}
                                                referrerPolicy="no-referrer"
                                                className="size-full object-cover"
                                                alt={`Proposed cover for ${book.name}`}
                                                onError={() => setFailedImages(prev => new Set(prev).add(suggestion.id))}
                                                onLoad={ev => {
                                                    if (suggestion.width !== null && suggestion.height !== null) return;
                                                    const { naturalWidth, naturalHeight } = ev.currentTarget;

                                                    if (naturalWidth > 0 && naturalHeight > 0) {
                                                        setLoadedDimensions(prev => ({
                                                            ...prev,
                                                            [suggestion.id]: { width: naturalWidth, height: naturalHeight },
                                                        }));
                                                    }
                                                }}
                                            />
                                        }
                                    </div>

                                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
                                        <div className="flex min-w-0 flex-col gap-2">
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <BookTitleLink bookId={book.id} name={book.name} className="text-base"/>
                                                    {book.authors &&
                                                        <p className="text-sm text-muted-foreground wrap-anywhere">
                                                            {book.authors}
                                                        </p>
                                                    }
                                                </div>
                                                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                                    {width !== null && height !== null && (
                                                        <Badge variant={isLowRes ? "warning" : "secondary"} className="tabular-nums">
                                                            {isLowRes && <AlertTriangle className="size-3"/>}
                                                            {isLowRes ? "Low res · " : ""}{width} × {height} px
                                                        </Badge>
                                                    )}
                                                    <Badge variant="secondary" className="gap-1 text-xs">
                                                        <Users className="size-3"/>
                                                        {formatNumber(book.usersCount)}
                                                    </Badge>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                                <span>#{book.id}</span>
                                                <span>·</span>
                                                <span>{formatNumber(book.pages)} p.</span>
                                                {book.releaseDate &&
                                                    <>
                                                        <span>·</span>
                                                        <MediaReleaseDate
                                                            precision="year"
                                                            date={book.releaseDate}
                                                        />
                                                    </>
                                                }
                                                {book.publishers &&
                                                    <>
                                                        <span>·</span>
                                                        <span className="wrap-anywhere">
                                                            {book.publishers}
                                                        </span>
                                                    </>
                                                }
                                            </div>

                                            {suggestion.reason &&
                                                <p className="text-sm text-muted-foreground wrap-anywhere">
                                                    {suggestion.reason}
                                                </p>
                                            }

                                            <a
                                                target="_blank"
                                                rel="noreferrer"
                                                href={suggestion.imageUrl}
                                                className="truncate text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                            >
                                                {suggestion.imageUrl}
                                            </a>
                                        </div>

                                        <div className="flex flex-col gap-3">
                                            <Separator/>
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <Link
                                                    to="/admin/missing-covers"
                                                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                                                    search={{ mediaType: MediaType.BOOKS, search: book.name, page: 1 }}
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
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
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
