import {ApiProviderType, MediaType, PrivacyType, SocialState} from "@/shared/utils/enums";


export interface ProviderSearchResults {
    hasNextPage: boolean;
    data: ProviderSearchResult[];
}


export interface ProviderSearchResult {
    name: string;
    image: string;
    mediaId?: number;
    id: number | string;
    privacy?: PrivacyType;
    inCurrentUserList?: boolean;
    followStatus?: SocialState | null;
    date: string | number | undefined | null;
    itemType: MediaType | typeof ApiProviderType.USERS;
}


export interface TrendsMedia {
    apiId: number;
    overview?: string;
    posterPath: string;
    displayName: string;
    mediaType: MediaType;
    releaseDate: string | number | undefined | null;
}
