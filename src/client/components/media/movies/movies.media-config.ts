import {MediaCategory, MediaType} from "@/shared/utils/enums";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {formatLocaleName} from "@/shared/utils/formatting/text";
import {formatCurrency, formatNumber} from "@/shared/utils/formatting/number";
import {moviesDefinition} from "@/shared/media-definitions/movies.definition";
import {defineMediaConfig} from "@/client/components/media/media-config.types";
import {MoviesUserDetails} from "@/client/components/media/movies/MoviesUserDetails";
import {tmdbSearchFilterDefinition} from "@/client/components/search/TmdbSearchFilters";
import {MoviesExtraSections} from "@/client/components/media/movies/MoviesExtraSections";
import {Clapperboard, DollarSign, Languages, Music2, UserRound, XLineTop} from "lucide-react";
import {MoviesInfoGrid, MoviesOverTitle, MoviesUnderTitle, MoviesUpComingAlert} from "@/client/components/media/movies/MoviesDetails";


export const moviesMediaConfig = defineMediaConfig({
    mediaType: MediaType.MOVIES,
    continue: null,
    renderProgress: null,
    infoGrid: MoviesInfoGrid,
    overTitle: MoviesOverTitle,
    underTitle: MoviesUnderTitle,
    upComingAlert: MoviesUpComingAlert,
    extraSections: MoviesExtraSections,
    mediaUserDetails: MoviesUserDetails,
    metadataFilters: {
        actors: { title: "Actors" },
        directors: { title: "Directors" },
        langs: { title: "Languages", render: name => formatLocaleName(name, "language") },
    },
    categories: {
        [MediaCategory.LANGUAGE]: {
            label: "Language",
            icon: Languages,
            sectionTitle: "Catalogue",
            descriptionVerb: "in",
            descriptionSuffix: "",
        },
        [MediaCategory.ACTOR]: {
            label: "Actor",
            icon: UserRound,
            sectionTitle: "Filmography",
            descriptionVerb: "featuring",
            descriptionSuffix: " in the cast",
        },
        [MediaCategory.CREATOR]: {
            label: "Director",
            icon: Clapperboard,
            descriptionSuffix: "",
            sectionTitle: "Filmography",
            descriptionVerb: "directed by",
        },
        [MediaCategory.COMPOSITOR]: {
            icon: Music2,
            label: "Composer",
            descriptionSuffix: "",
            sectionTitle: "Credits",
            descriptionVerb: "featuring music by",
        },
    },
    communityActivity: {
        countLabel: "Watched",
        extraLabel: "Rewatches",
        extraMetric: "totalRedo",
    },
    statistics: {
        getStatCards: (stats) => [
            {
                title: "Avg. Movie Duration",
                icon: XLineTop,
                value: stats.specificMediaStats.avgDuration === null
                    ? DEFAULT_DASH_FALLBACK
                    : `${formatNumber(stats.specificMediaStats.avgDuration, { fractionDigits: 0 })} min`,
            },
            {
                title: "Total Budget",
                icon: DollarSign,
                value: formatCurrency(stats.specificMediaStats.totalBudget),
            },
            {
                title: "Total Revenue",
                icon: DollarSign,
                value: formatCurrency(stats.specificMediaStats.totalRevenue),
            },
        ],
    },
    advancedSearch: {
        provider: moviesDefinition.externalSearch.provider,
        ...tmdbSearchFilterDefinition,
    },
});
