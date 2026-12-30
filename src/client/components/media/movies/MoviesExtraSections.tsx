import type {MediaType} from "@/shared/utils/enums";
import {MediaCardShelf} from "@/client/components/media/base/MediaCardShelf";
import {MediaDetailsProps} from "@/client/components/media/media-config.types";
import {MediaActorsSection} from "@/client/components/media/base/MediaDetailsComps";


export const MoviesExtraSections = ({ mediaType, media }: MediaDetailsProps<typeof MediaType.MOVIES>) => (
    <>
        <MediaActorsSection
            mediaType={mediaType}
            actors={media.actors}
        />
        <MediaCardShelf
            title="In The Same Series"
            mediaType={mediaType}
            items={media.collection ?? []}
        />
    </>
);
