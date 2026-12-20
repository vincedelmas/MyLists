import type {MediaType} from "@/lib/utils/enums";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/lib/media-definitions/base/media-sorting";
import {OverflowBadges} from "@/lib/client/components/general/OverflowBadges";
import {createMediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {buildBrowseFilterPills} from "@/lib/client/components/media/browse/AppliedFilters";
import {ROLLING_DATE_FILTERS} from "@/lib/client/components/media/browse/media-browse.config";


interface DynamicListBadgesProps {
    className?: string;
    sortLabel?: string;
    spec: DynamicListSpec;
    activeMediaTypes: readonly MediaType[];
}


const formatRuleBadges = (spec: DynamicListSpec) => {
    const singleMediaType = spec.mediaTypes !== "all" && spec.mediaTypes.length === 1 ? spec.mediaTypes[0] : undefined;
    const pills = buildBrowseFilterPills({ singleMediaType, filters: spec.filters, onRemove: () => {} });

    return pills.map(pill => {
        if (pill.key === "status" || pill.key === "flags" || pill.key === "activity") {
            return pill.valueTitle ?? pill.value;
        }
        if (pill.key === "search") {
            return `Title contains “${pill.value}”`;
        }
        if (pill.operator && ROLLING_DATE_FILTERS.some(row => row.key === pill.key)) {
            return `${pill.field} ${pill.operator} ${pill.value}`;
        }
        if (pill.operator === "is all of") {
            return `${pill.field} (all): ${pill.valueTitle ?? pill.value}`;
        }
        return `${pill.field}: ${pill.valueTitle ?? pill.value}`;
    });
};


export const DynamicListBadges = ({ spec, activeMediaTypes, className, sortLabel }: DynamicListBadgesProps) => {
    const isAll = spec.mediaTypes === "all" || spec.mediaTypes.length === ALL_MEDIA_TYPES.length;
    const mediaTypes = spec.mediaTypes === "all" ? activeMediaTypes : spec.mediaTypes;

    const sortingLabel = sortLabel ?? getMediaSortOptions(
        spec.mediaTypes === "all" || spec.mediaTypes.length === 0 ? ALL_MEDIA_TYPES : spec.mediaTypes,
        true,
    ).find(option => {
        const sort = MEDIA_SORT_DEFINITIONS[option.value];
        return sort.field === spec.sort.field && sort.direction === spec.sort.direction;
    })!.label;

    const badges = [
        ...createMediaTypeBadges(mediaTypes, isAll),
        ...[...formatRuleBadges(spec), sortingLabel].map((label, index) => ({
            key: `${index}-${label}`,
            content: <span>{label}</span>,
        })),
    ];

    return (
        <OverflowBadges
            badges={badges}
            label="List rules"
            itemLabel="list rule"
            className={className}
            overflowTitle="More list rules"
        />
    );
};
