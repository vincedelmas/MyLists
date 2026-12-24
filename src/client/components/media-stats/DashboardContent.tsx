import {MediaType} from "@/shared/utils/enums";
import {UserStatsResult} from "@/shared/types/user-stats.types";
import {OverviewDashboard} from "@/client/components/media-stats/OverviewDashboard";
import {MediaTypeDashboard} from "@/client/components/media-stats/MediaTypeDashboard";


interface DashboardContentProps {
    data: UserStatsResult;
    onSelectMediaType?: (mediaType: MediaType) => void;
}


export const DashboardContent = ({ data, onSelectMediaType }: DashboardContentProps) => {
    if (data.kind === "overview") {
        return (
            <OverviewDashboard
                stats={data}
                onSelectMediaType={onSelectMediaType}
            />
        );
    }

    return (
        <MediaTypeDashboard
            stats={data}
        />
    );
};
