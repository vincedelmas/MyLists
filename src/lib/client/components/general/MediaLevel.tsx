import {cn} from "@/lib/utils/classnames";
import {MediaType} from "@/lib/utils/enums";
import {getThemeColor} from "@/lib/client/theme";
import {calculateMediaLevel} from "@/lib/utils/media/level";


interface MediaLevelProps {
    className?: string;
    mediaType: MediaType;
    timeSpentMin: number;
    containerClassName?: string;
}


export const MediaLevel = ({ timeSpentMin, mediaType, containerClassName, className }: MediaLevelProps) => {
    const intLevel = Math.floor(calculateMediaLevel(timeSpentMin));

    return (
        <div className={cn("mx-auto flex items-center justify-center", containerClassName)}>
            <div className={cn("font-bold text-xl text", className)} style={{ color: getThemeColor(mediaType) }}>
                {intLevel}
            </div>
        </div>
    );
};
