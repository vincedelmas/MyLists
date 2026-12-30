import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {MEDIA_SORT_FIELD_LABELS} from "@/shared/media-definitions/base/media-sorting";
import {BookOpen, CalendarPlus, Clock3, Heart, MessageSquare, Pause, Play, Star, StarOff, type LucideIcon} from "lucide-react";


export const DYNAMIC_LIST_SORT_OPTIONS = (["addedAt", "lastUpdated", "title", "rating", "releaseDate"] as const)
    .map((value: DynamicListSpec["sort"]["field"]) => ({
        value,
        label: MEDIA_SORT_FIELD_LABELS[value],
    })) satisfies readonly {
    label: string;
    value: DynamicListSpec["sort"]["field"];
}[];


export const DYNAMIC_LIST_PRESET_ICONS: Record<string, LucideIcon> = {
    "In progress": Play,
    "Finished and loved": Star,
    "Recently added": CalendarPlus,
    "Paused for a while": Pause,
    "Your reading queue": BookOpen,
    "Your favorites, together": Heart,
    "Waiting for your rating": StarOff,
    "Plans older than six months": Clock3,
    "Your notes and reviews": MessageSquare,
};
