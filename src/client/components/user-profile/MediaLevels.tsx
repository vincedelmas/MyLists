import {Link} from "@tanstack/react-router";
import {MediaType} from "@/shared/utils/enums";
import {getThemeColor} from "@/client/utils/theme";
import {Progress} from "@/client/components/ui/progress";
import {MainThemeIcon} from "@/client/components/general/MainIcons";
import {getActiveMediaSettings} from "@/shared/utils/media/list-activation";
import {calculateMediaLevel} from "@/shared/utils/media/level";
import {formatPercent} from "@/shared/utils/formatting/number";
import {Card, CardContent, CardHeader, CardTitle} from "@/client/components/ui/card";


interface MediaLevelsProps {
    username: string
    settings: {
        active: boolean;
        timeSpent: number;
        mediaType: MediaType;
    }[];
}


export const MediaLevels = ({ username, settings }: MediaLevelsProps) => {
    return (
        <Card>
            <CardHeader>
                <CardTitle>Level Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
                <div className="space-y-6">
                    {getActiveMediaSettings(settings).map((data) =>
                        <MediaLevelBar
                            username={username}
                            key={data.mediaType}
                            mediaType={data.mediaType}
                            level={calculateMediaLevel(data.timeSpent)}
                        />
                    )}
                </div>
            </CardContent>
        </Card>
    );
};


interface MediaLevelBarProps {
    level: number;
    username: string;
    mediaType: MediaType;
}


const MediaLevelBar = ({ mediaType, username, level }: MediaLevelBarProps) => {
    const intLevel = Math.floor(level);
    const percent = (level - intLevel) * 100;

    return (
        <div>
            <div className="flex justify-between items-end mb-1">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <MainThemeIcon
                        size={16}
                        type={mediaType}
                    />
                    <Link to="/lists/tracking/$mediaType/$username" params={{ mediaType, username }}>
                            <span className="capitalize">
                                {mediaType}
                            </span>
                    </Link>
                </div>
                <span className="inline-block font-semibold text-sm tracking-wide" style={{ color: getThemeColor(mediaType) }}>
                    <div className="font-medium inline-block text-[11px] text-muted-foreground text-right">
                        ({formatPercent(percent, { fractionDigits: 0 })})
                    </div>
                    {" "} Lvl {intLevel}
                </span>
            </div>
            <Progress
                value={percent}
                color={getThemeColor(mediaType)}
                aria-label={`${mediaType} level progress`}
            />
        </div>
    );
};
