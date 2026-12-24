import {games, gamesList} from "@/server/database/schema";
import type {NameObj, UpdateMediaWithDetails} from "@/shared/types/media-common.types";


export type Game = typeof games.$inferSelect;
export type GamesList = typeof gamesList.$inferSelect;


export type UpsertGameWithDetails = {
    mediaData: typeof games.$inferInsert;
    genresData?: NameObj[];
    platformsData?: NameObj[];
    companiesData?: { name: string, developer: boolean, publisher: boolean }[];
};

export type UpdateGameWithDetails = UpdateMediaWithDetails<UpsertGameWithDetails>;
