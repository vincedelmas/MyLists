import type {MediaType} from "@/lib/utils/enums";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/lib/media-definitions/base/media-sorting";
import {OverflowBadges} from "@/lib/client/components/general/OverflowBadges";
import {createMediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {dynamicListRules} from "@/lib/client/components/dynamic-lists/dynamic-list.utils";


interface DynamicListBadgesProps {
    className?: string;
    sortLabel?: string;
    spec: DynamicListSpec;
    tagNames: Record<number, string>;
    activeMediaTypes: readonly MediaType[];
}


export const DynamicListBadges = ({ spec, tagNames, activeMediaTypes, className, sortLabel }: DynamicListBadgesProps) => {
    const isAll = spec.mediaTypes === "all" || spec.mediaTypes.length === ALL_MEDIA_TYPES.length;
    const mediaTypes = spec.mediaTypes === "all" ? activeMediaTypes : spec.mediaTypes;

    const sortingLabel = sortLabel ?? getMediaSortOptions(spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : spec.mediaTypes, true)
        .find(option => {
            const sort = MEDIA_SORT_DEFINITIONS[option.value];
            return sort.field === spec.sort.field && sort.direction === spec.sort.direction;
        })!.label;

    const badges = [
        ...createMediaTypeBadges(mediaTypes, isAll),
        ...[...dynamicListRules(spec, tagNames), sortingLabel].map((label, index) => ({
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
