import {Building2, PenLine, XLineTop} from "lucide-react";
import {formatNumber} from "@/shared/utils/formatting/number";
import {MediaCategory, MediaType} from "@/shared/utils/enums";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {defineMediaConfig} from "@/client/components/media/media-config.types";
import {MangaUserDetails} from "@/client/components/media/manga/MangaUserDetails";
import {getMangaContinueProgress} from "@/client/components/media/manga/continue-progress";
import {MangaInfoGrid, MangaOverTitle, MangaUnderTitle} from "@/client/components/media/manga/MangaDetails";


export const mangaMediaConfig = defineMediaConfig({
    mediaType: MediaType.MANGA,
    infoGrid: MangaInfoGrid,
    overTitle: MangaOverTitle,
    underTitle: MangaUnderTitle,
    mediaUserDetails: MangaUserDetails,
    renderProgress: (item) => {
        const total = "chapters" in item ? item.chapters : undefined;
        return (
            <div className="flex gap-x-1 items-center">
                ch. {item.currentChapter || DEFAULT_DASH_FALLBACK}{total ? `/${total}` : ""}
            </div>
        );
    },
    metadataFilters: {
        authors: { title: "Authors" },
        publishers: { title: "Publishers" },
    },
    continue: {
        getProgress: getMangaContinueProgress,
    },
    communityActivity: {
        countLabel: "Read",
        extraLabel: "Rereads",
        extraMetric: "totalRedo",
    },
    categories: {
        [MediaCategory.CREATOR]: {
            icon: PenLine,
            label: "Author",
            descriptionSuffix: "",
            sectionTitle: "Bibliography",
            descriptionVerb: "authored by",
        },
        [MediaCategory.PUBLISHER]: {
            icon: Building2,
            label: "Publisher",
            descriptionSuffix: "",
            sectionTitle: "Catalogue",
            descriptionVerb: "published by",
        },
    },
    statistics: {
        getStatCards: (stats) => [
            {
                icon: XLineTop,
                title: "Avg. Manga Length",
                value: stats.specificMediaStats.avgDuration === null
                    ? DEFAULT_DASH_FALLBACK
                    : `${formatNumber(stats.specificMediaStats.avgDuration, { fractionDigits: 0 })} chapters`,
            },
        ],
    },
});
