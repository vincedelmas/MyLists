import {MediaCategory, MediaType} from "@/lib/utils/enums";
import {formatNumber} from "@/lib/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {Building2, Cpu, Eye, Gamepad2, XLineTop} from "lucide-react";
import {gamesDefinition} from "@/lib/media-definitions/games/games.definition";
import {defineMediaConfig} from "@/lib/client/components/media/media-config.types";
import {DisplayPlaytime} from "@/lib/client/components/media/games/DisplayPlaytime";
import {getGamesColumns} from "@/lib/client/components/media/games/GamesListColumns";
import {GamesUserDetails} from "@/lib/client/components/media/games/GamesUserDetails";
import {GamesExtraSections} from "@/lib/client/components/media/games/GamesExtraSections";
import {getGamesContinueProgress} from "@/lib/client/components/media/games/continue-progress";
import {gameSearchFilterDefinition} from "@/lib/client/components/media/games/GameSearchFilters";
import {GamesInfoGrid, GamesOverTitle, GamesUnderTitle, GamesUpComingAlert} from "@/lib/client/components/media/games/GamesDetails";


export const gamesMediaConfig = defineMediaConfig({
    mediaType: MediaType.GAMES,
    categories: {
        [MediaCategory.PLATFORM]: {
            label: "Platform",
            icon: Gamepad2,
            sectionTitle: "Catalogue",
            descriptionVerb: "available on",
            descriptionSuffix: "",
        },
        [MediaCategory.ENGINE]: {
            label: "Engine",
            icon: Cpu,
            sectionTitle: "Catalogue",
            descriptionVerb: "built with",
            descriptionSuffix: "",
        },
        [MediaCategory.PERSPECTIVE]: {
            label: "Perspective",
            icon: Eye,
            sectionTitle: "Catalogue",
            descriptionVerb: "with the",
            descriptionSuffix: " perspective",
        },
        [MediaCategory.CREATOR]: {
            icon: Gamepad2,
            label: "Developer",
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
            descriptionVerb: "developed by",
        },
        [MediaCategory.PUBLISHER]: {
            icon: Building2,
            label: "Publisher",
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
            descriptionVerb: "published by",
        },
    },
    infoGrid: GamesInfoGrid,
    overTitle: GamesOverTitle,
    underTitle: GamesUnderTitle,
    upComingAlert: GamesUpComingAlert,
    extraSections: GamesExtraSections,
    mediaListColumns: getGamesColumns,
    mediaUserDetails: GamesUserDetails,
    renderProgress: (item) => (
        <DisplayPlaytime
            status={item.status}
            playtime={item.playtime}
            achievementsTotal={item.achievementsTotal}
            achievementsUnlocked={item.achievementsUnlocked}
        />
    ),
    metadataFilters: {
        companies: { title: "Companies", type: "search" },
        platforms: { title: "Platforms", type: "checkbox" },
    },
    continue: {
        getProgress: getGamesContinueProgress,
    },
    communityActivity: {
        countLabel: "Played",
        extraLabel: "Playtime",
        extraMetric: "totalPlaytime",
    },
    statistics: {
        getStatCards: (stats) => [
            {
                icon: XLineTop,
                title: "Avg. Game Playtime",
                subtitle: "All games included",
                value: stats.specificMediaStats.avgDuration === null
                    ? DEFAULT_DASH_FALLBACK
                    : `${formatNumber(stats.specificMediaStats.avgDuration, { fractionDigits: 1 })} hours`,
            },
        ],
    },
    advancedSearch: {
        provider: gamesDefinition.externalSearch.provider,
        ...gameSearchFilterDefinition,
    },
});
