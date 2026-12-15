import {Crown} from "lucide-react";
import {cn} from "@/lib/utils/classnames";
import {formatRating} from "@/lib/client/ratings";
import {RatingSystemType} from "@/lib/utils/enums";
import type {MediaOfYearItem} from "@/lib/types/media-of-year.types";
import {DisplayRating} from "@/lib/client/components/media/base/DisplayRating";
import {DisplayComment} from "@/lib/client/components/media/base/DisplayComment";
import {MediaReleaseDate} from "@/lib/client/components/media/base/MediaReleaseDate";
import {
    MediaCard,
    MediaCardDetails,
    MediaCardFooter,
    MediaCardLeftCorner,
    MediaCardMeta,
    MediaCardSignals,
    MediaCardTitle,
    MediaCardType,
} from "@/lib/client/components/media/base/MediaCard";


interface MediaOfYearCardProps {
    showBlurb?: boolean;
    item: MediaOfYearItem;
    ratingSystem: RatingSystemType;
}


export const MediaOfYearCard = ({ item, ratingSystem, showBlurb = false }: MediaOfYearCardProps) => {
    const rating = formatRating(ratingSystem, item.rating, true);

    return (
        <MediaCard
            mediaType={item.mediaType}
            item={{ mediaId: item.mediaId, mediaName: item.mediaName, mediaCover: item.mediaCover }}
            className={cn(
                item.isOverall &&
                "[&_img]:ring-2 [&_img]:ring-gold/80 [&_img]:shadow-[0_8px_22px_-6px_color-mix(in_oklch,var(--gold)_38%,black)]",
            )}
        >
            {item.isOverall &&
                <MediaCardLeftCorner className="*:data-[slot=badge]:border-gold/60 *:data-[slot=badge]:bg-black/80 *:data-[slot=badge]:text-gold">
                    <Crown className="size-3" aria-hidden="true"/>
                    <span className="mt-0.5">MOTY</span>
                </MediaCardLeftCorner>
            }
            <MediaCardType mediaType={item.mediaType}/>
            <MediaCardFooter>
                <MediaCardTitle title={item.mediaName} className="tracking-tight">
                    {item.mediaName}
                </MediaCardTitle>
                <MediaCardMeta>
                    <MediaCardDetails>
                        {rating !== null &&
                            <span className="font-semibold text-foreground [&>div]:text-xs [&_svg]:size-3!">
                                <DisplayRating rating={rating}/>
                            </span>
                        }
                        <MediaReleaseDate
                            precision="year"
                            date={item.releaseDate}
                        />
                    </MediaCardDetails>
                    {showBlurb && item.blurb &&
                        <MediaCardSignals>
                            <DisplayComment content={item.blurb}/>
                        </MediaCardSignals>
                    }
                </MediaCardMeta>
            </MediaCardFooter>
        </MediaCard>
    );
};
