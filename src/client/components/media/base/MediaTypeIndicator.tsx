import {cn} from "@/client/utils/classnames";
import {MediaType} from "@/shared/utils/enums";
import {capitalize} from "@/shared/utils/formatting/text";
import {MainThemeIcon} from "@/client/components/general/MainIcons";


interface MediaTypeProps {
    size?: number;
    className?: string;
    mediaType: MediaType;
}


export const MediaTypeIcon = ({ mediaType, className, size = 14 }: MediaTypeProps) => {
    const label = capitalize(mediaType);

    return (
        <span title={label} className={cn("inline-flex shrink-0 items-center justify-center", className)}>
            <MainThemeIcon type={mediaType} size={size}/>
            <span className="sr-only">
                {label}
            </span>
        </span>
    );
};


export const MediaTypeText = ({ mediaType, className }: Omit<MediaTypeProps, "size">) => {
    return (
        <span className={cn("capitalize", className)}>
            {mediaType}
        </span>
    );
};
