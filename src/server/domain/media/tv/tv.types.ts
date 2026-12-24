import {series, seriesList} from "@/server/database/schema";
import type {TvSeasonState} from "@/shared/schemas/user-media.schema";
import type {EpsPerSeasonType, NameObj, UpdateMediaWithDetails} from "@/shared/types/media-common.types";


export type TvType = typeof series.$inferSelect;
export type TvList = typeof seriesList.$inferSelect;
export type TvListUpdate = TvList & { seasonChanges?: (Pick<TvSeasonState, "season"> & Partial<Pick<TvSeasonState, "rating" | "redo">>)[] };


export type UpsertTvWithDetails = {
    mediaData: typeof series.$inferInsert;
    actorsData?: NameObj[];
    networkData?: NameObj[];
    genresData?: NameObj[] | null;
    seasonsData?: EpsPerSeasonType[];
};

export type UpdateTvWithDetails = UpdateMediaWithDetails<UpsertTvWithDetails>;
