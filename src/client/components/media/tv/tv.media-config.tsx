import type {ExtractStatsByType} from "@/client/rpc/types";
import {formatNumber, zeroPad} from "@/shared/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {formatLocaleName} from "@/shared/utils/formatting/text";
import {MediaCategory, MediaType, TvMediaType} from "@/shared/utils/enums";
import {TvUserDetails} from "@/client/components/media/tv/TvUserDetails";
import {TvSeasonPopover} from "@/client/components/media/tv/TvSeasonPopover";
import {TvExtraSections} from "@/client/components/media/tv/TvExtraSections";
import {getTvContinueProgress} from "@/client/components/media/tv/continue-progress";
import {DisplayEpsAndSeasons} from "@/client/components/media/tv/DisplayEpsAndSeasons";
import {Clapperboard, Globe, Languages, RadioTower, SquareStack, UserRound, XLineTop} from "lucide-react";
import {TvInfoGrid, TvOverTitle, TvUnderTitle, TvUpComingAlert} from "@/client/components/media/tv/TvDetails";
import {defineMediaConfig, MediaClientConfig, MediaStatCardDefinition} from "@/client/components/media/media-config.types";


const getTvStatCards = (stats: ExtractStatsByType<TvMediaType>): MediaStatCardDefinition[] => [
    {
        icon: XLineTop,
        title: stats.mediaType === MediaType.ANIME ? "Avg. Anime Duration" : "Avg. Series Duration",
        value: stats.specificMediaStats.avgDuration
            ? `${formatNumber(stats.specificMediaStats.avgDuration / 60, { fractionDigits: 1, locale: "en" })} hours`
            : DEFAULT_DASH_FALLBACK,
    },
    {
        icon: SquareStack,
        title: "Total Seasons",
        value: formatNumber(stats.specificMediaStats.totalSeasons),
    },
];


const animeMetadataFilters = {
    actors: { title: "Actors" },
    creators: { title: "Creators" },
    networks: { title: "Networks" },
} satisfies MediaClientConfig<typeof MediaType.ANIME>["metadataFilters"];


const seriesMetadataFilters = {
    ...animeMetadataFilters,
    langs: { title: "Languages", render: name => formatLocaleName(name, "language") },
    countries: { title: "Countries", render: name => formatLocaleName(name, "region") },
} satisfies MediaClientConfig<typeof MediaType.SERIES>["metadataFilters"];


const createTvMediaConfig = <T extends TvMediaType>(mediaType: T, metadataFilters: MediaClientConfig<T>["metadataFilters"]) => defineMediaConfig<T>({
    mediaType,
    metadataFilters,
    infoGrid: TvInfoGrid,
    overTitle: TvOverTitle,
    underTitle: TvUnderTitle,
    upComingAlert: TvUpComingAlert,
    extraSections: TvExtraSections,
    mediaUserDetails: TvUserDetails,
    renderProgress: (item) => (
        <DisplayEpsAndSeasons
            status={item.status}
            currentSeason={item.currentSeason}
            currentEpisode={item.currentEpisode}
        />
    ),
    renderRating: (props) => <TvSeasonPopover kind="rating" mediaType={mediaType} {...props}/>,
    renderRedo: (props) => <TvSeasonPopover kind="redo" mediaType={mediaType} {...props}/>,
    formatReleaseLabel: (item) => item.seasonToAir != null && item.episodeToAir != null
        ? `S${zeroPad(item.seasonToAir)} · E${zeroPad(item.episodeToAir)}`
        : "Next episode",
    continue: {
        getProgress: getTvContinueProgress,
    },
    statistics: {
        getStatCards: getTvStatCards,
    },
    communityActivity: {
        countLabel: "Watched",
        extraMetric: "totalRedo",
        extraLabel: "Rewatched seasons",
    },
    categories: {
        [MediaCategory.COUNTRY]: {
            icon: Globe,
            label: "Country",
            descriptionSuffix: "",
            descriptionVerb: "from",
            sectionTitle: "Catalogue",
        },
        [MediaCategory.LANGUAGE]: {
            icon: Languages,
            label: "Language",
            descriptionVerb: "in",
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
        },
        [MediaCategory.ACTOR]: {
            label: "Actor",
            icon: UserRound,
            sectionTitle: "Filmography",
            descriptionVerb: "featuring",
            descriptionSuffix: " in the cast",
        },
        [MediaCategory.CREATOR]: {
            label: "Creator",
            icon: Clapperboard,
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
            descriptionVerb: "created by",
        },
        [MediaCategory.PLATFORM]: {
            label: "Network",
            icon: RadioTower,
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
            descriptionVerb: "aired on",
        },
    },
});


export const seriesMediaConfig = createTvMediaConfig(MediaType.SERIES, seriesMetadataFilters);


export const animeMediaConfig = createTvMediaConfig(MediaType.ANIME, animeMetadataFilters);
