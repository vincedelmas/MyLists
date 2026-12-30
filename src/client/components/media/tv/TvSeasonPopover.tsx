import {useState} from "react";
import {RotateCw, Star} from "lucide-react";
import {useQuery} from "@tanstack/react-query";
import {formatRating} from "@/client/utils/ratings";
import {Button} from "@/client/components/ui/button";
import {Spinner} from "@/client/components/ui/spinner";
import {FieldError} from "@/client/components/ui/field";
import {orpc} from "@/client/rpc/client";
import {RatingSystemType, TvMediaType} from "@/shared/utils/enums";
import {Popover, PopoverContent, PopoverTitle, PopoverTrigger} from "@/client/components/ui/popover";


interface TvSeasonPopoverProps {
    compact?: boolean;
    userId: number;
    mediaId: number;
    value: number | null;
    mediaType: TvMediaType;
    kind: "rating" | "redo";
    ratingSystem: RatingSystemType;
}


export const TvSeasonPopover = ({ kind, value, mediaType, mediaId, userId, ratingSystem, compact = false }: TvSeasonPopoverProps) => {
    const [open, setOpen] = useState(false);
    const query = useQuery(orpc.userMedia.getTvSeasons.queryOptions({
        input: { mediaType, mediaId, userId },
        enabled: open,
    }));

    if (value === null || (kind === "redo" && value === 0)) {
        return null;
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
                className="flex items-center gap-1 text-sm"
                aria-label={kind === "rating" ? "View season ratings" : "View season rewatches"}
            >
                {kind === "rating"
                    ? <Star size={15} className="text-rating"/>
                    : <RotateCw size={15} className="text-success"/>
                }
                <span>
                    {kind === "rating"
                        ? formatRating(ratingSystem, value)
                        : compact ? value : `${value} S.`
                    }
                </span>
            </PopoverTrigger>
            <PopoverContent className="w-64 max-h-80 overflow-y-auto scrollbar-thin p-3">
                <PopoverTitle>
                    {kind === "rating"
                        ? "Season ratings"
                        : "Season rewatches"
                    }
                </PopoverTitle>

                {query.isPending &&
                    <Spinner className="mx-auto" aria-label="Loading seasons"/>
                }

                {query.isError &&
                    <FieldError>
                        Could not load seasons.
                        <Button variant="ghost" onClick={() => query.refetch()}>
                            Retry
                        </Button>
                    </FieldError>
                }

                {query.data?.map(s =>
                    <div key={s.season} className="flex items-center justify-between gap-3">
                        <div className="flex flex-col">
                            <span>Season {s.season}</span>
                            {s.episodes === null &&
                                <span className="text-xs text-muted-foreground">
                                    Unavailable · excluded
                                </span>
                            }
                        </div>
                        <span className="tabular-nums">
                            {kind === "rating"
                                ? formatRating(ratingSystem, s.rating)
                                : `${s.redo}x`
                            }
                        </span>
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
};
