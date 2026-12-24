import type {MediaType, RatingSystemType} from "@/shared/utils/enums";
import type {MediaOfYearItem} from "@/shared/types/media-of-year.types";
import type {YearRecapService} from "@/server/domain/year-recap/year-recap.service";


export const YEAR_RECAP_FIRST_YEAR = 2026;
export const yearRecapReleaseModes = ["automatic", "enabled", "disabled"] as const;

export type YearRecapReleaseMode = (typeof yearRecapReleaseModes)[number];

export type YearRecapReleaseStatus = {
    year: number;
    isAvailable: boolean;
    mode: YearRecapReleaseMode;
    automaticReleaseAt: string;
};

export type YearRecapTitle = {
    name: string;
    hours: number;
    repeats: number;
    mediaId: number;
    progress: number;
    favorite: boolean;
    imageCover: string;
    completions: number;
    mediaType: MediaType;
    rating: number | null;
    releaseDate: string | null;
};

export type YearRecap = Awaited<ReturnType<YearRecapService["getYearRecap"]>> & {
    mediaOfYear: MediaOfYearItem[];
    user: {
        name: string;
        ratingSystem: RatingSystemType;
    };
};
