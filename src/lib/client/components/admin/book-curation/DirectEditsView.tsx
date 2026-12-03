import {ChangeEvent, useId, useState} from "react";
import {Link} from "@tanstack/react-router";
import {MediaType} from "@/lib/utils/enums";
import {cn} from "@/lib/utils/classnames";
import {Badge} from "@/lib/client/components/ui/badge";
import {Card, CardContent} from "@/lib/client/components/ui/card";
import {Field, FieldLabel} from "@/lib/client/components/ui/field";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {Pagination} from "@/lib/client/components/general/Pagination";
import type {AdminBookCurationEditItem} from "@/lib/types/admin.types";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {RelativeTime} from "@/lib/client/components/general/RelativeTime";
import {ChevronDown, FileText, History, Pencil, SearchX, Tag} from "lucide-react";
import {BookTitleLink, CurationEmptyState} from "@/lib/client/components/admin/book-curation/MergePrimitives";


interface DirectEditsViewProps {
    page: number;
    pages: number;
    total: number;
    search?: string;
    localSearch: string;
    items: AdminBookCurationEditItem[];
    onPageChange: (page: number) => void;
    onSearchChange: (ev: ChangeEvent<HTMLInputElement>) => void;
}


export function DirectEditsView(props: DirectEditsViewProps) {
    const { page, pages, total, search, localSearch, items, onPageChange, onSearchChange } = props;

    const fieldId = useId();
    const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
    const isPastLastPage = total > 0 && page > pages;

    const toggleExpanded = (id: number) => {
        setExpandedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    return (
        <div className="flex min-w-0 flex-col gap-4">
            <Field>
                <FieldLabel htmlFor={`${fieldId}-search`}>
                    Filter direct metadata edits
                </FieldLabel>
                <SearchInput
                    value={localSearch}
                    id={`${fieldId}-search`}
                    onChange={onSearchChange}
                    placeholder="Title, author, genre, or #id…"
                />
            </Field>

            {items.length === 0 ?
                <CurationEmptyState
                    icon={search ? SearchX : History}
                    isPastLastPage={isPastLastPage}
                    onGoToLastPage={() => onPageChange(pages)}
                    message={search
                        ? "No direct edits match your search."
                        : "No direct genre or synopsis edits recorded yet."
                    }
                />
                :
                <div className="flex min-w-0 flex-col gap-3">
                    {items.map(edit => {
                        const { book } = edit;
                        const genresUpdated = edit.nextGenres !== null;
                        const isExpanded = expandedIds.has(edit.id);

                        return (
                            <Card key={edit.id} size="sm" className="min-w-0 bg-card">
                                <CardContent className="flex min-w-0 items-start gap-3">
                                    <img
                                        alt=""
                                        loading="lazy"
                                        src={book.imageCover}
                                        className="h-14 w-9.5 shrink-0 rounded border object-cover"
                                    />
                                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <BookTitleLink bookId={book.id} name={book.name} className="text-sm"/>
                                                <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                                                    <span>#{book.id}</span>
                                                    {book.authors &&
                                                        <>
                                                            <span>·</span>
                                                            <span className="wrap-anywhere">{book.authors}</span>
                                                        </>
                                                    }
                                                    <span>·</span>
                                                    <RelativeTime date={edit.createdAt}/>
                                                </div>
                                            </div>
                                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                                {genresUpdated && (
                                                    <Badge variant="secondary" className="gap-1 text-[11px]">
                                                        <Tag className="size-3"/>
                                                        Genres
                                                    </Badge>
                                                )}
                                                {edit.synopsisUpdated && (
                                                    <Badge variant="secondary" className="gap-1 text-[11px]">
                                                        <FileText className="size-3"/>
                                                        Synopsis
                                                    </Badge>
                                                )}
                                                <Link
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    to="/details/edit/$mediaType/$mediaId"
                                                    params={{ mediaType: MediaType.BOOKS, mediaId: book.id }}
                                                    className={buttonVariants({ variant: "outline", size: "xs" })}
                                                >
                                                    <Pencil className="size-3"/>
                                                    Edit
                                                </Link>
                                            </div>
                                        </div>

                                        {genresUpdated && (
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                {edit.nextGenres!.map(genre => (
                                                    <Badge key={genre} variant="outline" className="text-[11px]">
                                                        {genre}
                                                    </Badge>
                                                ))}
                                                {edit.previousGenres && edit.previousGenres.length > 0 && (
                                                    <span className="text-[11px] text-muted-foreground">
                                                        (was: {edit.previousGenres.join(", ")})
                                                    </span>
                                                )}
                                            </div>
                                        )}

                                        {edit.synopsisUpdated && (
                                            <div className="mt-1 flex flex-col gap-1.5">
                                                <p className="line-clamp-2 text-xs text-muted-foreground">
                                                    {edit.nextSynopsis ?? "Synopsis cleared."}
                                                </p>
                                                <div>
                                                    <Button
                                                        size="xs"
                                                        type="button"
                                                        variant="ghost"
                                                        aria-expanded={isExpanded}
                                                        onClick={() => toggleExpanded(edit.id)}
                                                        className="-ml-2 text-muted-foreground"
                                                    >
                                                        <ChevronDown className={cn("size-3.5 transition-transform", !isExpanded && "-rotate-90")}/>
                                                        Compare before / after
                                                    </Button>
                                                </div>
                                                {isExpanded && (
                                                    <div className="grid gap-2.5 md:grid-cols-2">
                                                        <div className="rounded-md border bg-muted/30 p-2.5">
                                                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                                Before
                                                            </p>
                                                            <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                                                                {edit.previousSynopsis || "Empty"}
                                                            </p>
                                                        </div>
                                                        <div className="rounded-md border bg-muted/30 p-2.5">
                                                            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                                                After
                                                            </p>
                                                            <p className="whitespace-pre-wrap text-xs text-foreground">
                                                                {edit.nextSynopsis || "Empty"}
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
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
