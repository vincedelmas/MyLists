import {ActivityKind, type MediaType, type Status} from "@/lib/utils/enums";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {createMediaSelectItems} from "@/lib/client/components/general/media-type-options";


export const ACTIVITY_KIND_OPTIONS: readonly { value: ActivityKind; label: string }[] = [
    { value: ActivityKind.ALL, label: "All activity" },
    { value: ActivityKind.COMPLETED, label: "Completed" },
    { value: ActivityKind.PROGRESSED, label: "Progressed" },
    { value: ActivityKind.REDO, label: "Re-experienced" },
];


export const PERSONAL_FLAG_FILTERS = [
    { key: "favorite", field: "Favorites", label: "Favorites only", pillLabel: "Favorites" },
    { key: "comment", field: "Comments", label: "Has comment", pillLabel: "Has comment" },
] as const;


export const MEDIA_BROWSE_LIBRARY_OPTIONS = [
    { value: "all", label: "All titles" },
    { value: "in", label: "In my list" },
    { value: "out", label: "Not in my list" },
];


const MULTI_STATUS_VALUE = "__multi__";


export const getAvailableMediaStatuses = (mediaTypes: readonly MediaType[]): Status[] => {
    return [...new Set(mediaTypes.flatMap(type => getMediaDefinition(type).statuses))];
};


export const createToolbarMediaTypeSelect = (
    mediaTypes: readonly MediaType[],
    selected: MediaType | undefined,
    onChange: (next: MediaType | undefined) => void,
) => {
    const available = [...new Set([...mediaTypes, ...(selected ? [selected] : [])])];

    return {
        key: "mediaType",
        label: "Filter by media type",
        value: selected ?? "all",
        items: createMediaSelectItems(available, { leading: "all", leadingLabel: "All types" }),
        onChange: (next: string) => onChange(next === "all" ? undefined : next as MediaType),
    };
};


export const createToolbarStatusSelect = (
    statuses: readonly Status[],
    selected: readonly Status[] | undefined,
    onChange: (next: Status[] | undefined) => void,
) => {
    const active = selected ? [...new Set(selected)] : [];
    const available = [...new Set([...statuses, ...active])];
    const items: { value: string; label: string }[] = [
        ...(active.length > 1 ? [{ value: MULTI_STATUS_VALUE, label: `${active.length} statuses` }] : []),
        { value: "all", label: "All statuses" },
        ...available.map(status => ({ value: status, label: status })),
    ];

    const value = active.length > 1
        ? MULTI_STATUS_VALUE
        : active.length === 1
            ? active[0]
            : "all";

    return {
        key: "status",
        items,
        value,
        label: "Filter by status",
        onChange: (next: string) => {
            if (next === MULTI_STATUS_VALUE) return;
            onChange(next === "all" ? undefined : [next as Status]);
        },
    };
};
