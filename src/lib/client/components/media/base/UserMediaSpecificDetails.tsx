import {MediaType} from "@/lib/utils/enums";
import {mediaConfig} from "@/lib/client/components/media/media-config";
import type {MediaUserDetailsProps} from "@/lib/client/components/media/media-config.types";


export const UserMediaSpecificDetails = <T extends MediaType>(props: MediaUserDetailsProps<T>) => {
    const SpecificDetailsComponent = mediaConfig[props.mediaType].mediaUserDetails;

    return <SpecificDetailsComponent {...props}/>;
};
