import {Status} from "@/shared/utils/enums";


import {zeroPad} from "@/shared/utils/formatting/number";
import {canShowProgress} from "@/shared/utils/media/status";


interface DisplayEpsAndSeasonsProps {
    status: Status;
    currentSeason: number;
    currentEpisode: number;
}


export const DisplayEpsAndSeasons = ({ status, currentSeason, currentEpisode }: DisplayEpsAndSeasonsProps) => {
    if (!canShowProgress(status)) {
        return null;
    }

    return (
        <div className="flex gap-x-2 items-center tracking-wide">
            S{zeroPad(currentSeason)}.E{zeroPad(currentEpisode)}
        </div>
    );
};
