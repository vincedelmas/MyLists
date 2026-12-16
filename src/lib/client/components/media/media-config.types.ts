import {Tags, type LucideIcon} from "lucide-react";
import type {ComponentType, ReactNode} from "react";
import type {ColumnDef} from "@tanstack/react-table";
import type {MediaStatsFor} from "@/lib/types/user-stats.types";
import type {MediaCommunityActivityStats} from "@/lib/types/user-media.types";
import type {MediaFilterKeyFor} from "@/lib/media-definitions/definition.registry";
import type {ContinueConfig} from "@/lib/client/components/continue/continue.utils";
import type {AdvancedSearchFilterDefinition} from "@/lib/types/advanced-search.types";
import type {ColumnConfigProps} from "@/lib/client/components/media/base/BaseListTable";
import type {mediaTableFeatures} from "@/lib/client/components/media/media-table-features";
import {MediaCategory, type ApiProviderType, type MediaType, type RatingSystemType} from "@/lib/utils/enums";
import type {UpdateUserMediaMutationOptions} from "@/lib/client/react-query/query-mutations/user-media.mutations";
import type {ExtractFollowByType, ExtractListByType, ExtractMediaDetailsByType, ExtractUserMediaByType} from "@/lib/types/query.options.types";


export interface MediaDetailsProps<T extends MediaType> {
    mediaType: T;
    media: ExtractMediaDetailsByType<T>;
}


export interface MediaUserDetailsProps<T extends MediaType> {
    mediaType: T;
    userMedia: ExtractUserMediaByType<T>;
    mutationOptions?: UpdateUserMediaMutationOptions;
    media: T extends MediaType
        ? Pick<ExtractMediaDetailsByType<T>, Extract<keyof ExtractMediaDetailsByType<T>, "chapters" | "epsPerSeason">>
        : never;
}


type MediaProgressItem<T extends MediaType> = ExtractListByType<T> | ExtractFollowByType<T>["userMedia"];


interface MediaRatingSlotProps {
    userId: number;
    mediaId: number;
    value: number | null;
    ratingSystem: RatingSystemType;
}


interface MediaRedoSlotProps {
    value: number;
    userId: number;
    mediaId: number;
    compact?: boolean;
    ratingSystem: RatingSystemType;
}


export interface AdvancedSearchConfig extends AdvancedSearchFilterDefinition {
    provider: ApiProviderType;
}


export interface MediaStatCardDefinition {
    title: string;
    value: ReactNode;
    icon?: LucideIcon;
    subtitle?: string;
}


interface MediaCategoryPresentation {
    label: string;
    icon: LucideIcon;
    sectionTitle: string;
    descriptionVerb: string;
    descriptionSuffix: string;
}


interface MediaFilterPresentation {
    title: string;
    type: "checkbox" | "search";
    render?: (name: string) => string;
}


export interface MediaClientConfig<T extends MediaType> {
    mediaType: T;
    advancedSearch?: AdvancedSearchConfig;
    infoGrid: ComponentType<MediaDetailsProps<T>>;
    overTitle: ComponentType<MediaDetailsProps<T>>;
    underTitle: ComponentType<MediaDetailsProps<T>>;
    upComingAlert?: ComponentType<MediaDetailsProps<T>>;
    extraSections?: ComponentType<MediaDetailsProps<T>>;
    renderRedo?: (props: MediaRedoSlotProps) => ReactNode;
    mediaUserDetails: ComponentType<MediaUserDetailsProps<T>>;
    renderRating?: (props: MediaRatingSlotProps) => ReactNode;
    renderProgress: ((item: MediaProgressItem<T>) => ReactNode) | null;
    categories: Partial<Record<MediaCategory, MediaCategoryPresentation>>;
    metadataFilters: Readonly<Record<MediaFilterKeyFor<T>, MediaFilterPresentation>>;
    continue: ContinueConfig<T> | (T extends typeof MediaType.MOVIES ? null : never);
    mediaListColumns: (props: ColumnConfigProps) => ColumnDef<typeof mediaTableFeatures, ExtractListByType<T>>[];
    communityActivity: {
        countLabel: string;
        extraLabel: string;
        extraMetric: keyof Pick<MediaCommunityActivityStats, "totalRedo" | "totalPlaytime">;
    };
    statistics: {
        getStatCards: (stats: MediaStatsFor<T>) => MediaStatCardDefinition[];
    };
}


export type MediaConfigRegistry = {
    [T in MediaType]: MediaClientConfig<T>;
};


export const defineMediaConfig = <T extends MediaType>(config: MediaClientConfig<T>) => {
    return {
        ...config,
        categories: {
            [MediaCategory.GENRE]: {
                label: "Genre",
                icon: Tags,
                sectionTitle: "Catalogue",
                descriptionVerb: "in the",
                descriptionSuffix: " genre",
            },
            ...config.categories,
        },
    };
}
