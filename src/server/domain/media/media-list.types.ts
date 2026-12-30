import type {MediaListData} from "@/shared/types/media-list.types";
import type {SelectResultFields} from "drizzle-orm/query-builders/select.types";
import type {MediaType, RatingSystemType, Status} from "@/shared/utils/enums";
import type {MediaDefinitionFor} from "@/server/domain/media/media.registries";


export type MediaListBaseRow = {
    userId: number;
    mediaId: number;
    status: Status;
    favorite: boolean;
    mediaName: string;
    imageCover: string;
    rating: number | null;
    comment: string | null;
    common?: boolean;
    ratingSystem: RatingSystemType;
};


type MediaListRowByType = {
    [T in MediaType]: MediaListBaseRow & SelectResultFields<MediaDefinitionFor<T>["persistence"]["listSelectionExtras"]>;
};


export type MediaListDataByType = {
    [K in MediaType]: MediaListData<MediaListRowByType[K]>;
};
