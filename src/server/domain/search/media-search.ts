import {MediaType} from "@/shared/utils/enums";
import {getMediaModule} from "@/server/domain/media/media.registries";
import type {ProviderSearchResult} from "@/shared/types/provider.types";


export const enrichSearchResultsWithMembership = (userId: number, items: ProviderSearchResult[]) => {
    const itemsByMediaType = new Map<MediaType, ProviderSearchResult[]>();
    for (const item of items) {
        const mediaType = item.itemType as MediaType;
        const group = itemsByMediaType.get(mediaType);

        if (group) group.push(item);
        else itemsByMediaType.set(mediaType, [item]);
    }

    const membershipByItem = new Map<string, { mediaId: number; inCurrentUserList: boolean }>();

    for (const [mediaType, mediaItems] of itemsByMediaType) {
        const mediaReads = getMediaModule(mediaType).reads;
        const storedMedia = mediaReads.findByApiIds(mediaItems.map(({ id }) => id));
        const userMediaIds = new Set(mediaReads.findUserMediaIds(userId, storedMedia.map(({ id }) => id)));

        for (const { id, apiId } of storedMedia) {
            membershipByItem.set(`${mediaType}:${apiId}`, {
                mediaId: id,
                inCurrentUserList: userMediaIds.has(id),
            });
        }
    }

    return items.map((item) => ({
        ...item,
        ...membershipByItem.get(`${item.itemType}:${item.id}`),
    }));
};
