import {TvMediaType} from "@/shared/utils/enums";
import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const tvSeasonsOptions = (mediaType: TvMediaType, mediaId: number, userId: number) => {
    return queryOptions({
        queryKey: ["tvSeasons", mediaType, mediaId, userId] as const,
        queryFn: () => rpc.userMedia.getTvSeasons({ mediaType, mediaId, userId }),
    });
};
