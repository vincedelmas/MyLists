import {useState} from "react";
import {Search, SearchX} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {ImportItemStatus} from "@/lib/utils/enums";
import {Badge} from "@/lib/client/components/ui/badge";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {EmptyState} from "@/lib/client/components/general/EmptyState";
import {SearchInput} from "@/lib/client/components/general/SearchInput";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {extractYear, formatDateForDb} from "@/lib/utils/formatting/date";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {formatImportedPayloadSummary, formatImportMediaType} from "@/lib/utils/imports";
import {MediaListIndicator} from "@/lib/client/components/media/base/MediaListIndicator";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import {useResolveImportItemMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";
import {importCandidateSearchOptions, type ImportJobItem} from "@/lib/client/react-query/query-options/imports.options";


interface ImportMatchDialogProps {
    jobId: number;
    onClose: () => void;
    item: ImportJobItem | null;
}


function ImportMatchDialogBody({ jobId, item, onClose }: { jobId: number; item: ImportJobItem; onClose: () => void }) {
    const initialQuery = item.name?.trim() ?? "";
    const resolveMutation = useResolveImportItemMutation();
    const [inputValue, setInputValue] = useState(initialQuery);
    const [submittedQuery, setSubmittedQuery] = useState(initialQuery);
    const [resolvingId, setResolvingId] = useState<string | null>(null);
    const searchQuery = useQuery(importCandidateSearchOptions(jobId, item.id, submittedQuery));

    const payloadSummary = formatImportedPayloadSummary(item.payload);

    const handleSearchSubmit = () => {
        const trimmed = inputValue.trim();
        if (!trimmed) return;

        if (trimmed === submittedQuery) {
            void searchQuery.refetch();
            return;
        }

        setSubmittedQuery(trimmed);
    };

    const handleSelectCandidate = (candidate: NonNullable<typeof searchQuery.data>[number]) => {
        const key = `${candidate.mediaType}:${candidate.id}`;
        setResolvingId(key);

        resolveMutation.mutate({
            data: {
                jobId,
                itemId: item.id,
                externalApiId: candidate.id,
                resolvedMediaType: candidate.mediaType,
            },
        }, {
            onSuccess: (result) => {
                toast.add({
                    type: "success",
                    title: result.status === ImportItemStatus.COMPLETED
                        ? `Added "${candidate.name}" silently to your list.`
                        : `"${candidate.name}" is already in your list — marked as existing.`,
                });
                onClose();
            },
            onSettled: () => {
                setResolvingId(null);
            },
        });
    };

    return (
        <>
            <DialogHeader className="pr-8">
                <DialogTitle className="flex flex-wrap items-center gap-2">
                    <span>Find &amp; add silently</span>
                    <Badge variant="outline">
                        {formatImportMediaType(item.mediaType)}
                    </Badge>
                </DialogTitle>
                <DialogDescription className="space-y-1">
                    <span className="block">
                        Original entry:{" "}
                        <span className="font-medium text-foreground">
                            {item.name ?? "Untitled"}
                            {item.releaseDate ? ` (${item.releaseDate})` : ""}
                        </span>
                    </span>
                    <span className="block">
                        {payloadSummary
                            ? `Applies ${payloadSummary} without logging activity or history.`
                            : "Added without logging activity or history."
                        }
                    </span>
                </DialogDescription>
            </DialogHeader>

            <form
                className="flex gap-2"
                onSubmit={(ev) => {
                    ev.preventDefault();
                    handleSearchSubmit();
                }}
            >
                <SearchInput
                    autoFocus
                    className="flex-1"
                    value={inputValue}
                    aria-label="Search title"
                    placeholder="Search title..."
                    onChange={(ev) => setInputValue(ev.target.value)}
                />
                <Button
                    type="submit"
                    variant="outline"
                    disabled={!inputValue.trim() || searchQuery.isFetching}
                >
                    Search
                </Button>
            </form>

            <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {!submittedQuery ?
                    <EmptyState
                        icon={Search}
                        className="py-8"
                        message="Enter a title above to search."
                    />
                    : searchQuery.isLoading ?
                        <div className="flex justify-center py-8">
                            <Spinner/>
                        </div>
                        : searchQuery.isError ?
                            <InlineErrorContainer>
                                Search failed. Please try again.
                            </InlineErrorContainer>
                            : !searchQuery.data || searchQuery.data.length === 0 ?
                                <EmptyState
                                    icon={SearchX}
                                    className="py-8"
                                    message={`No matches found for "${submittedQuery}". Try a shorter or alternative title.`}
                                />
                                :
                                searchQuery.data.map((candidate) => {
                                    const candidateKey = `${candidate.mediaType}:${candidate.id}`;
                                    const year = extractYear(formatDateForDb(candidate.date));

                                    return (
                                        <div key={candidateKey} className="flex items-center justify-between gap-3 rounded-lg border bg-muted/20 p-2.5">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <img
                                                    alt={candidate.name}
                                                    src={candidate.image}
                                                    className="h-14 w-10 shrink-0 rounded bg-muted object-cover"
                                                />
                                                <div className="min-w-0 space-y-1">
                                                    <div className="truncate text-sm font-medium">
                                                        {candidate.name}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                                        <span className="inline-flex items-center gap-1">
                                                            <MainThemeIcon
                                                                size={13}
                                                                type={candidate.mediaType}
                                                            />
                                                            {formatImportMediaType(candidate.mediaType)}
                                                        </span>
                                                        {year !== DEFAULT_DASH_FALLBACK &&
                                                            <span className="tabular-nums">· {year}</span>
                                                        }
                                                        {candidate.inCurrentUserList &&
                                                            <MediaListIndicator
                                                                presentation="inline"
                                                                mediaName={candidate.name}
                                                                className="text-xs [&_svg]:size-3.5"
                                                            />
                                                        }
                                                    </div>
                                                </div>
                                            </div>

                                            <LoadingButton
                                                size="sm"
                                                className="shrink-0"
                                                disabled={resolveMutation.isPending}
                                                isLoading={resolvingId === candidateKey}
                                                onClick={() => handleSelectCandidate(candidate)}
                                                variant={candidate.inCurrentUserList ? "outline" : "default"}
                                            >
                                                {candidate.inCurrentUserList
                                                    ? "Mark existing"
                                                    : "Select & Add"
                                                }
                                            </LoadingButton>
                                        </div>
                                    );
                                })
                }
            </div>
        </>
    );
}


export function ImportMatchDialog({ jobId, item, onClose }: ImportMatchDialogProps) {
    return (
        <Dialog
            open={item !== null}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className="sm:max-w-xl">
                {item &&
                    <ImportMatchDialogBody
                        item={item}
                        key={item.id}
                        jobId={jobId}
                        onClose={onClose}
                    />
                }
            </DialogContent>
        </Dialog>
    );
}
