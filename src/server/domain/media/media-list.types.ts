import type {MediaType} from "@/shared/utils/enums";
import type {MediaListData} from "@/shared/types/media-list.types";
import type {SelectResultFields} from "drizzle-orm/query-builders/select.types";
import type {ServerMediaDefinitionFor} from "@/server/media-definitions/definition.registry";


export type MediaListRowByType = {
    [T in MediaType]: SelectResultFields<ServerMediaDefinitionFor<T>["persistence"]["listQuery"]["selection"]>;
};


export type MediaListDataByType = {
    [K in MediaType]: MediaListData<MediaListRowByType[K]>;
};
