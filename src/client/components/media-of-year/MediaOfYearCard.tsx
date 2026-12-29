import {Crown} from "lucide-react";
import {cn} from "@/client/utils/classnames";
import {formatRating} from "@/client/utils/ratings";
import {RatingSystemType} from "@/shared/utils/enums";
import type {MediaOfYearItem} from "@/shared/types/media-of-year.types";
import {DisplayRating} from "@/client/components/media/base/DisplayRating";
import {DisplayComment} from "@/client/components/media/base/DisplayComment";
import {MediaReleaseDate} from "@/client/components/media/base/MediaReleaseDate";
import {
    MediaCard,
    MediaCardDetails,
    MediaCardFooter,
    MediaCardLeftCorner,
    MediaCardMeta,
    MediaCardSignals,
    MediaCardTitle,
    MediaCardType,
} from "@/client/components/media/base/MediaCard";


export type MediaOfYearCardItem = Omit<MediaOfYearItem, "blurb" | "position"> & {
    blurb?: string | null;
};


interface MediaOfYearCardProps {
    showBlurb?: boolean;
    item: MediaOfYearCardItem;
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
