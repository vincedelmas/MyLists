import {MediaType, Status} from "@/shared/utils/enums";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";


export const DYNAMIC_LIST_PRESETS = [
    {
        version: 2,
        display: "grid",
        mediaTypes: "all",
        title: "Plans older than six months",
        sort: { field: "addedAt", direction: "asc" },
        filters: { status: [Status.PLANNED], addedBefore: { monthsAgo: 6 } },
    },
    {
        version: 2,
        display: "grid",
        mediaTypes: "all",
        filters: { favorite: true },
        title: "Your favorites, together",
        sort: { field: "rating", direction: "desc" },
    },
    {
        version: 2,
        display: "grid",
        mediaTypes: "all",
        title: "Finished and loved",
        sort: { field: "rating", direction: "desc" },
        filters: { status: [Status.COMPLETED], minRating: 8 },
    },
    {
        version: 2,
        display: "grid",
        mediaTypes: "all",
        title: "In progress",
        filters: { status: [Status.IN_PROGRESS] },
        sort: { field: "lastUpdated", direction: "desc" },
    },
    {
        version: 2,
        display: "grid",
        mediaTypes: "all",
        title: "Recently added",
        filters: { addedWithin: { monthsAgo: 1 } },
        sort: { field: "addedAt", direction: "desc" },
    },
    {
        version: 2,
        display: "table",
        mediaTypes: "all",
        title: "Waiting for your rating",
        sort: { field: "lastUpdated", direction: "desc" },
        filters: { status: [Status.COMPLETED], rated: false },
    },
    {
        version: 2,
        display: "table",
        mediaTypes: "all",
        title: "Paused for a while",
        sort: { field: "lastUpdated", direction: "asc" },
        filters: { status: [Status.ON_HOLD], updatedBefore: { monthsAgo: 3 } },
    },
    {
        version: 2,
        display: "grid",
        title: "Your reading queue",
        filters: { status: [Status.PLANNED] },
        sort: { field: "addedAt", direction: "asc" },
        mediaTypes: [MediaType.BOOKS, MediaType.MANGA],
    },
    {
        version: 2,
        display: "table",
        mediaTypes: "all",
        filters: { comment: true },
        title: "Your notes and reviews",
        sort: { field: "lastUpdated", direction: "desc" },
    },
] satisfies DynamicListSpec[];
