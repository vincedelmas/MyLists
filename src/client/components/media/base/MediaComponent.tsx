import {MediaType} from "@/shared/utils/enums";
import {getMediaConfig} from "@/client/components/media/media-config";
import {ExtractMediaDetailsByType} from "@/client/rpc/types";


interface MediaComponentProps<T extends MediaType> {
    mediaType: T;
    media: ExtractMediaDetailsByType<T>;
    name: "overTitle" | "underTitle" | "infoGrid" | "upComingAlert" | "extraSections";
}


export const MediaComponent = <T extends MediaType>({ mediaType, media, name }: MediaComponentProps<T>) => {
    const MediaComponent = getMediaConfig(mediaType)[name];

    return (
        <>
            {MediaComponent &&
                <MediaComponent
                    media={media}
                    mediaType={mediaType}
                />
            }
        </>
    );
};
