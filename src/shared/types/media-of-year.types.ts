import type {MediaType, RatingSystemType} from "@/shared/utils/enums";


export const MEDIA_OF_YEAR_MAX_ITEMS = 6;
export const MEDIA_OF_YEAR_MIN_YEAR = 1900;
export const MEDIA_OF_YEAR_MAX_YEAR = 2100;
export const MEDIA_OF_YEAR_BLURB_MAX_LENGTH = 160;


export const isMediaOfYearEditable = (year: number, currentYear: number, isCurrentYearUnlocked: boolean) => {
    if (!Number.isInteger(year) || year < MEDIA_OF_YEAR_MIN_YEAR || year > currentYear) return false;
    return year < currentYear || isCurrentYearUnlocked;
};


export interface MediaOfYearItem {
    mediaId: number;
    position: number;
    mediaName: string;
    mediaCover: string;
    isOverall: boolean;
    mediaType: MediaType;
    blurb: string | null;
    rating: number | null;
    releaseDate: string | null;
}


export interface MediaOfYearGroup {
    year: number;
    items: MediaOfYearItem[];
}


export interface UserMediaOfYearData {
    currentYear: number;
    years: MediaOfYearGroup[];
    activeMediaTypes: MediaType[];
    isCurrentYearUnlocked: boolean;
    currentYearAutomaticReleaseAt: string;
    user: {
        id: number;
        name: string;
        ratingSystem: RatingSystemType;
    };
}
