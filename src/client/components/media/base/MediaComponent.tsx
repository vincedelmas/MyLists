import {MediaType} from "@/shared/utils/enums";
import {mediaConfig} from "@/client/components/media/media-config";
import {ExtractMediaDetailsByType} from "@/client/react-query/query.options.types";


interface MediaComponentProps<T extends MediaType> {
    mediaType: T;
    media: ExtractMediaDetailsByType<T>;
    name: "overTitle" | "underTitle" | "infoGrid" | "upComingAlert" | "extraSections";
}


export const MediaComponent = <T extends MediaType>({ mediaType, media, name }: MediaComponentProps<T>) => {
    const MediaComponent = mediaConfig[mediaType][name];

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
