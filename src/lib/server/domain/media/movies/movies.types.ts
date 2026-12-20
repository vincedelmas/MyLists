import {movies, moviesList} from "@/lib/server/database/schema";
import type {NameObj, UpdateMediaWithDetails} from "@/lib/types/media-common.types";


export type Movie = typeof movies.$inferSelect;
export type MoviesList = typeof moviesList.$inferSelect;


export type UpsertMovieWithDetails = {
    mediaData: typeof movies.$inferInsert;
    actorsData?: NameObj[];
    genresData?: NameObj[];
};

export type UpdateMovieWithDetails = UpdateMediaWithDetails<UpsertMovieWithDetails>;
