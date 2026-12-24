import {MediaType} from "@/shared/utils/enums";
import {mediaConfig} from "@/client/components/media/media-config";
import type {MediaUserDetailsProps} from "@/client/components/media/media-config.types";


export const UserMediaSpecificDetails = <T extends MediaType>(props: MediaUserDetailsProps<T>) => {
    const SpecificDetailsComponent = mediaConfig[props.mediaType].mediaUserDetails;

    return <SpecificDetailsComponent {...props}/>;
};
