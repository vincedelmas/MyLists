import {Building2, PenLine, XLineTop} from "lucide-react";
import {formatNumber} from "@/lib/utils/formatting/number";
import {MediaCategory, MediaType} from "@/lib/utils/enums";
import {DEFAULT_DASH_FALLBACK} from "@/lib/utils/constants";
import {defineMediaConfig} from "@/lib/client/components/media/media-config.types";
import {getMangaColumns} from "@/lib/client/components/media/manga/MangaListColumns";
import {MangaUserDetails} from "@/lib/client/components/media/manga/MangaUserDetails";
import {getMangaContinueProgress} from "@/lib/client/components/media/manga/continue-progress";
import {MangaInfoGrid, MangaOverTitle, MangaUnderTitle} from "@/lib/client/components/media/manga/MangaDetails";


export const mangaMediaConfig = defineMediaConfig({
    mediaType: MediaType.MANGA,
    infoGrid: MangaInfoGrid,
    overTitle: MangaOverTitle,
    underTitle: MangaUnderTitle,
    mediaListColumns: getMangaColumns,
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
        authors: { title: "Authors", type: "search" },
        publishers: { title: "Publishers", type: "search" },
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
