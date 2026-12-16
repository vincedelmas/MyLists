import {useState} from "react";
import {MediaType} from "@/lib/utils/enums";
import {ChevronDown, ChevronUp} from "lucide-react";
import {Button} from "@/lib/client/components/ui/button";
import {SimpleMedia} from "@/lib/types/media-common.types";
import {useBreakpoint} from "@/lib/client/hooks/use-breakpoint";
import {MediaReleaseDate} from "@/lib/client/components/media/base/MediaReleaseDate";
import {MediaSectionTitle} from "@/lib/client/components/media/base/MediaDetailsComps";
import {MediaCard, MediaCardDetails, MediaCardFooter, MediaCardMeta, MediaCardTitle} from "@/lib/client/components/media/base/MediaCard";


const INITIAL_COUNT = 5;


interface MediaCardShelfProps {
    title: string;
    step?: number;
    mediaType: MediaType;
    items: SimpleMedia[];
}


export const MediaCardShelf = ({ title, mediaType, items, step }: MediaCardShelfProps) => {
    const isBelowSm = useBreakpoint("sm");
    const [itemsToShow, setItemsToShow] = useState(INITIAL_COUNT);

    if (items.length === 0) return null;

    const isExpanded = itemsToShow >= items.length;
    const visibleItems = isBelowSm ? items : items.slice(0, itemsToShow);

    const handleToggle = () => {
        if (isExpanded) setItemsToShow(INITIAL_COUNT);
        else setItemsToShow((prev) => (step ? Math.min(prev + step, items.length) : items.length));
    };

    return (
        <section>
            <MediaSectionTitle title={title}/>
            <div className="flex flex-nowrap gap-3 overflow-x-auto pb-4 scrollbar-thin sm:grid sm:grid-cols-5 sm:gap-y-6 sm:overflow-visible">
                {visibleItems.map((item) =>
                    <div key={item.mediaId} className="w-32 flex-none sm:w-full">
                        <MediaCard item={item} mediaType={mediaType}>
                            <MediaCardFooter>
                                <MediaCardTitle title={item.mediaName} className="tracking-tight">
                                    {item.mediaName}
                                </MediaCardTitle>
                                <MediaCardMeta>
                                    <MediaCardDetails>
                                        <MediaReleaseDate date={item.releaseDate}/>
                                    </MediaCardDetails>
                                </MediaCardMeta>
                            </MediaCardFooter>
                        </MediaCard>
                    </div>
                )}
            </div>

            {!isBelowSm && items.length > INITIAL_COUNT &&
                <div className="text-end -mt-1">
                    <Button variant="hover" size="sm" onClick={handleToggle}>
                        {isExpanded
                            ? <>Show Less <ChevronUp/></>
                            : <>Show More <ChevronDown/></>
                        }
                    </Button>
                </div>
            }
        </section>
    );
};
