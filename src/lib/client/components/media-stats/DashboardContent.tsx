import {MediaType} from "@/lib/utils/enums";
import {UserStatsResult} from "@/lib/types/user-stats.types";
import {OverviewDashboard} from "@/lib/client/components/media-stats/OverviewDashboard";
import {MediaTypeDashboard} from "@/lib/client/components/media-stats/MediaTypeDashboard";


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
