import {MEDIA_RATING_MAX} from "@/lib/utils/constants";
import {capitalize} from "@/lib/utils/formatting/text";
import {getMediaSortOptions} from "@/lib/utils/media/sorting";
import {isActivityFilterActive} from "@/lib/utils/media/activity";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {ALL_MEDIA_TYPES} from "@/lib/media-definitions/definition.registry";
import {MEDIA_SORT_DEFINITIONS} from "@/lib/media-definitions/base/media-sorting";
import {
    formatActivityFilterLabel,
    formatRangeBand,
    getMediaFilterGroups,
} from "@/lib/client/components/media/browse/media-filter.utils";


export const dynamicListRules = (spec: DynamicListSpec, tagNames: Record<number, string>) => {
    const rules: string[] = [];

    const {
        search, statuses, addedBefore, addedWithin, updatedBefore, minRating, maxRating,
        rated, favorite, hasComment, minReleaseYear, maxReleaseYear, genres, activity,
    } = spec.filters;

    if (search) {
        rules.push(`Title contains “${search}”`);
    }

    if (statuses) {
        rules.push(statuses.length ? statuses.join(" or ") : "No statuses");
    }

    if (addedBefore) {
        rules.push(`Added over ${addedBefore.monthsAgo} ${addedBefore.monthsAgo === 1 ? "month" : "months"} ago`);
    }

    if (addedWithin) {
        rules.push(`Added in the last ${addedWithin.monthsAgo} ${addedWithin.monthsAgo === 1 ? "month" : "months"}`);
    }

    if (updatedBefore) {
        rules.push(`Not updated in ${updatedBefore.monthsAgo} ${updatedBefore.monthsAgo === 1 ? "month" : "months"}`);
    }

    if (rated !== undefined) {
        rules.push(rated ? "Rated titles" : "Unrated titles");
    }

    if (hasComment !== undefined) {
        rules.push(hasComment ? "With a comment" : "Without a comment");
    }

    if (genres?.length) {
        rules.push(`Genre: ${genres.join(" or ")}`);
    }

    if (isActivityFilterActive(activity)) {
        rules.push(formatActivityFilterLabel(activity!));
    }

    const releaseRule = formatRangeBand(minReleaseYear, maxReleaseYear, {
        both: (min, max) => `Released ${min}–${max}`,
        min: min => `Released from ${min}`,
        max: max => `Released through ${max}`,
    });
    if (releaseRule) rules.push(releaseRule);

    const ratingRule = formatRangeBand(minRating, maxRating, {
        both: (min, max) => `Rated ${min}–${max} / ${MEDIA_RATING_MAX}`,
        min: min => `Rated at least ${min} / ${MEDIA_RATING_MAX}`,
        max: max => `Rated at most ${max} / ${MEDIA_RATING_MAX}`,
    });
    if (ratingRule) rules.push(ratingRule);

    if (favorite !== undefined) {
        rules.push(favorite ? "Favorites only" : "Excluding favorites");
    }

    const groups = [
        ...getMediaFilterGroups(spec.filters.mediaFilters),
        ...Object.entries(spec.filters.mediaFilters ?? {}).flatMap(([mediaType, filters]) =>
            (filters.tagRules ?? []).flatMap(rule => getMediaFilterGroups({ [mediaType]: {
                tags: rule.tags?.map(id => tagNames[id]),
                tagsMatch: rule.tagsMatch,
                excludeTags: rule.excludeTags?.map(id => tagNames[id]),
            } })),
        ),
    ];
    for (const group of groups) {
        rules.push(`${group.label}: ${group.items.map(item => item.label).join(group.matchAll ? " and " : " or ")}`);
    }

    return rules;
};


export const dynamicListBadgeLabels = (spec: DynamicListSpec, tagNames: Record<number, string>, sortLabel?: string) => {
    const mediaTypesLabels = spec.mediaTypes === "all"
        ? ["All media"]
        : spec.mediaTypes.map(type => capitalize(type));

    const sortingLabel = sortLabel ?? getMediaSortOptions(spec.mediaTypes === "all" ? ALL_MEDIA_TYPES : spec.mediaTypes, true)
        .find(option => {
            const sort = MEDIA_SORT_DEFINITIONS[option.value];
            return sort.field === spec.sort.field && sort.direction === spec.sort.direction;
        })!.label;

    return [...mediaTypesLabels, ...dynamicListRules(spec, tagNames), sortingLabel];
}
