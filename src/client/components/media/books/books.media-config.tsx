import {PenLine, XLineTop} from "lucide-react";
import {MediaCategory, MediaType} from "@/shared/utils/enums";
import {formatNumber} from "@/shared/utils/formatting/number";
import {DEFAULT_DASH_FALLBACK} from "@/shared/utils/constants";
import {formatLocaleName} from "@/shared/utils/formatting/text";
import {booksDefinition} from "@/shared/media-definitions/books.definition";
import {defineMediaConfig} from "@/client/components/media/media-config.types";
import {BooksUserDetails} from "@/client/components/media/books/BookUserDetails";
import {getBooksContinueProgress} from "@/client/components/media/books/continue-progress";
import {BookCustomDetailsForm} from "@/client/components/media/books/BookCustomDetailsForm";
import {bookSearchFilterDefinition} from "@/client/components/media/books/BookSearchFilters";
import {BooksInfoGrid, BooksOverTitle, BooksUnderTitle} from "@/client/components/media/books/BooksDetails";


export const booksMediaConfig = defineMediaConfig({
    infoGrid: BooksInfoGrid,
    overTitle: BooksOverTitle,
    mediaType: MediaType.BOOKS,
    underTitle: BooksUnderTitle,
    mediaUserDetails: BooksUserDetails,
    customTabExtra: BookCustomDetailsForm,
    getDisplayTitle: (_media, userMedia) => userMedia.customTitle,
    renderProgress: (item) => {
        const total = "pages" in item ? item.pages : item.customPages;
        return (
            <div className="flex gap-x-1 items-center">
                p. {item.actualPage || DEFAULT_DASH_FALLBACK}{total ? `/${total}` : ""}
            </div>
        );
    },
    metadataFilters: {
        authors: { title: "Authors" },
        langs: { title: "Languages", render: name => formatLocaleName(name, "language") },
    },
    continue: {
        getProgress: getBooksContinueProgress,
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
            descriptionVerb: "written by",
        },
    },
    statistics: {
        getStatCards: (stats) => [
            {
                icon: XLineTop,
                title: "Avg. Book Length",
                value: stats.specificMediaStats.avgDuration === null
                    ? DEFAULT_DASH_FALLBACK
                    : `${formatNumber(stats.specificMediaStats.avgDuration)} pages`,
            },
        ],
    },
    advancedSearch: {
        provider: booksDefinition.externalSearch.provider,
        ...bookSearchFilterDefinition,
    },
});
