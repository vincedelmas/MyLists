import {Cat, Monitor} from "lucide-react";
import {MediaType} from "@/shared/utils/enums";


export const seriesTheme = {
    icon: Monitor,
    mediaType: MediaType.SERIES,
} as const;


export const animeTheme = {
    icon: Cat,
    mediaType: MediaType.ANIME,
} as const;
