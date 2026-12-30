import {Tags, type LucideIcon} from "lucide-react";
import type {ComponentType, ReactNode} from "react";
import type {ExtractStatsByType} from "@/client/rpc/types";
import type {MediaCommunityActivityStats} from "@/shared/types/user-media.types";
import type {ReleaseCalendarItem} from "@/shared/types/release-calendar.types";
import type {ContinueMediaType, MediaFilterKeyFor} from "@/shared/media-definitions/definition.registry";
import type {ContinueConfig} from "@/client/components/continue/continue.utils";
import type {AdvancedSearchFilterDefinition} from "@/client/components/search/advanced-search.types";
import {MediaCategory, type ApiProviderType, type MediaType, type RatingSystemType} from "@/shared/utils/enums";
import type {useUpdateUserMediaMutation} from "@/client/rpc/mutations/user-media.mutations";
import type {ExtractFollowByType, ExtractListByType, ExtractMediaDetailsByType, ExtractUserMediaByType} from "@/client/rpc/types";


export interface MediaDetailsProps<T extends MediaType> {
    mediaType: T;
    media: ExtractMediaDetailsByType<T>;
}


export interface MediaUserDetailsProps<T extends MediaType> {
    mediaType: T;
    backlogMode: boolean;
    userMedia: ExtractUserMediaByType<T>;
    updateUserMediaMutation: ReturnType<typeof useUpdateUserMediaMutation>;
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
    render?: (name: string) => string;
}


export interface MediaCustomTabExtraProps<T extends MediaType> {
    disabled?: boolean;
    userMedia: ExtractUserMediaByType<T>;
}


export interface MediaClientConfig<T extends MediaType> {
    mediaType: T;
    advancedSearch?: AdvancedSearchConfig;
    infoGrid: ComponentType<MediaDetailsProps<T>>;
    overTitle: ComponentType<MediaDetailsProps<T>>;
    underTitle: ComponentType<MediaDetailsProps<T>>;
    upComingAlert?: ComponentType<MediaDetailsProps<T>>;
    extraSections?: ComponentType<MediaDetailsProps<T>>;
    customTabExtra?: ComponentType<MediaCustomTabExtraProps<T>>;
    renderRedo?: (props: MediaRedoSlotProps) => ReactNode;
    mediaUserDetails: ComponentType<MediaUserDetailsProps<T>>;
    renderRating?: (props: MediaRatingSlotProps) => ReactNode;
    renderProgress: ((item: MediaProgressItem<T>) => ReactNode) | null;
    formatReleaseLabel?: (item: ReleaseCalendarItem) => string;
    getDisplayTitle?: (media: { name?: string }, userMedia: ExtractUserMediaByType<T>) => string | undefined;
    categories: Partial<Record<MediaCategory, MediaCategoryPresentation>>;
    metadataFilters: Readonly<Record<MediaFilterKeyFor<T>, MediaFilterPresentation>>;
    continue: ContinueConfig<T> | ([T] extends [ContinueMediaType] ? never : null);
    communityActivity: {
        countLabel: string;
        extraLabel: string;
        extraMetric: keyof Pick<MediaCommunityActivityStats, "totalRedo" | "totalPlaytime">;
    };
    statistics: {
        getStatCards: (stats: ExtractStatsByType<T>) => MediaStatCardDefinition[];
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
