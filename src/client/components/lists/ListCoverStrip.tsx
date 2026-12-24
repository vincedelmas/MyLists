import {ImageOff, Layers3} from "lucide-react";
import type {MediaType} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";


interface ListCoverStripProps {
    covers: {
        mediaId: number;
        mediaType: MediaType;
        imageCover: string;
    }[];
}


export const ListCoverStrip = ({ covers }: ListCoverStripProps) => {
    const visibleCovers = covers.slice(0, 4);

    return (
        <div
            aria-hidden="true"
            className="pointer-events-none grid h-28 w-full shrink-0 overflow-hidden bg-muted/20 sm:h-auto sm:w-44 sm:self-stretch xl:w-52"
            style={{ gridTemplateColumns: `repeat(${Math.max(visibleCovers.length, 1)}, minmax(0, 1fr))` }}
        >
            {visibleCovers.length === 0
                ? <div className="flex size-full items-center justify-center text-muted-foreground"><Layers3 className="size-8"/></div>
                : visibleCovers.map(cover =>
                    <div key={toItemKey(cover)} className="relative min-w-0 overflow-hidden bg-muted">
                        {cover.imageCover
                            ? <img src={cover.imageCover} alt="" loading="lazy" className="absolute inset-0 size-full object-cover"/>
                            : <div className="flex size-full items-center justify-center text-muted-foreground"><ImageOff className="size-4"/></div>
                        }
                    </div>
                )
            }
        </div>
    );
};
