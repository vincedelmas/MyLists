import {Cat, Monitor} from "lucide-react";
import {MediaType} from "@/lib/utils/enums";


export const seriesTheme = {
    icon: Monitor,
    mediaType: MediaType.SERIES,
} as const;


export const animeTheme = {
    icon: Cat,
    mediaType: MediaType.ANIME,
} as const;
