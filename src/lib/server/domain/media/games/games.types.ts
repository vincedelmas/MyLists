import {games, gamesList} from "@/lib/server/database/schema";
import type {NameObj, UpdateMediaWithDetails} from "@/lib/types/media-common.types";


export type Game = typeof games.$inferSelect;
export type GamesList = typeof gamesList.$inferSelect;


export type UpsertGameWithDetails = {
    mediaData: typeof games.$inferInsert;
    genresData?: NameObj[];
    platformsData?: NameObj[];
    companiesData?: { name: string, developer: boolean, publisher: boolean }[];
};

export type UpdateGameWithDetails = UpdateMediaWithDetails<UpsertGameWithDetails>;
