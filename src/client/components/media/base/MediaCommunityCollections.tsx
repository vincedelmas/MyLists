import {orpc} from "@/client/rpc/client";
import type {MediaType} from "@/shared/utils/enums";
import {useSuspenseQuery} from "@tanstack/react-query";
import {CollectionCard} from "@/client/components/collections/CollectionCard";
import {MediaSectionTitle} from "@/client/components/media/base/MediaDetailsComps";


interface MediaCommunityCollectionsProps {
    mediaId: number;
    mediaType: MediaType;
}


export const MediaCommunityCollections = ({ mediaId, mediaType }: MediaCommunityCollectionsProps) => {
    const collections = useSuspenseQuery(orpc.collections.getMediaCommunity.queryOptions({
        input: { mediaId, mediaType },
    })).data;
    if (!collections.length) return null;

    return (
        <section>
            <MediaSectionTitle title="Popular Collections"/>
            <div className="grid gap-3 grid-cols-1">
                {collections.map((collection) =>
                    <CollectionCard
                        key={collection.id}
                        collection={collection}
                    />
                )}
            </div>
        </section>
    );
};
