import {MediaType} from "@/shared/utils/enums";
import {booksServerDefinition} from "@/server/media-definitions/books.definition";
import {gamesServerDefinition} from "@/server/media-definitions/games.definition";
import {mangaServerDefinition} from "@/server/media-definitions/manga.definition";
import {animeServerDefinition} from "@/server/media-definitions/tv.definition";
import {moviesServerDefinition} from "@/server/media-definitions/movies.definition";
import {seriesServerDefinition} from "@/server/media-definitions/tv.definition";
import type {AnyServerMediaDefinition} from "@/server/media-definitions/media.definition";


export type ServerMediaDefinitionFor<T extends MediaType> = typeof serverMediaDefinitions[T];


const serverMediaDefinitions = {
    [MediaType.SERIES]: seriesServerDefinition,
    [MediaType.ANIME]: animeServerDefinition,
    [MediaType.MOVIES]: moviesServerDefinition,
    [MediaType.GAMES]: gamesServerDefinition,
    [MediaType.BOOKS]: booksServerDefinition,
    [MediaType.MANGA]: mangaServerDefinition,
} as const satisfies Record<MediaType, AnyServerMediaDefinition>;


export const getServerMediaDefinition = (mediaType: MediaType): AnyServerMediaDefinition => {
    return serverMediaDefinitions[mediaType];
};
