import {manga, mangaList} from "@/lib/server/database/schema";
import type {NameObj, UpdateMediaWithDetails} from "@/lib/types/media-common.types";


export type Manga = typeof manga.$inferSelect;
export type MangaList = typeof mangaList.$inferSelect;


export type UpsertMangaWithDetails = {
    mediaData: typeof manga.$inferInsert;
    genresData?: NameObj[];
    authorsData?: NameObj[];
};

export type UpdateMangaWithDetails = UpdateMediaWithDetails<UpsertMangaWithDetails>;
