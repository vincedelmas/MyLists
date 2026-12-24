import {books, booksList} from "@/server/database/schema";
import type {NameObj, UpdateMediaWithDetails} from "@/shared/types/media-common.types";


export type Book = typeof books.$inferSelect;
export type BooksList = typeof booksList.$inferSelect;


export type UpsertBooksWithDetails = {
    mediaData: typeof books.$inferInsert;
    genresData?: NameObj[];
    authorsData?: NameObj[];
};

export type UpdateBooksWithDetails = UpdateMediaWithDetails<UpsertBooksWithDetails>;
