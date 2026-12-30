import {uniqueBy} from "@/shared/utils/arrays-objects";
import {Status, UpdateType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {LogPayload} from "@/server/types/user-updates.types";
import type {MangaReads} from "@/server/domain/media/manga/manga.reads";
import {manga, mangaAuthors, mangaGenre, mangaList} from "@/server/database/schema";
import {ChapterPayload, RedoPayload, StatusPayload} from "@/shared/types/user-media.types";
import {mangaServerDefinition, MangaServerDefinition} from "@/server/domain/media/manga/manga.definition";
import {Manga, MangaList, UpdateMangaWithDetails, UpsertMangaWithDetails} from "@/server/domain/media/manga/manga.types";
import {
    createMediaMutations,
    insertMediaRelations,
    replaceMediaRelations,
    updateMediaRecord,
    upsertMediaRecord,
} from "@/server/domain/media/base/media.mutations";


export function createMangaMutations(
    reads: Pick<MangaReads, "findById" | "findUserMedia">,
    definition: MangaServerDefinition = mangaServerDefinition,
) {
    function insertUserMedia(userId: number, media: Manga, newStatus: Status) {
        const newTotal = (newStatus === Status.COMPLETED) ? (media.chapters ?? 0) : 0;

        const [newMedia] = getDbClient()
            .insert(mangaList)
            .values({
                userId,
                total: newTotal,
                status: newStatus,
                mediaId: media.id,
                currentChapter: newTotal,
            })
            .returning()
            .all();

        return newMedia;
    }

    function storeMediaWithDetails({ mediaData, authorsData, genresData }: UpsertMangaWithDetails) {
        const tx = getDbClient();
        const mediaId = upsertMediaRecord(tx, manga, mediaData);

        insertMediaRelations(tx, mangaAuthors, mediaId, authorsData);
        insertMediaRelations(tx, mangaGenre, mediaId, genresData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, authorsData, genresData }: UpdateMangaWithDetails) {
        const tx = getDbClient();
        const media = updateMediaRecord(tx, manga, mediaData);
        if (!media) return false;

        replaceMediaRelations(tx, mangaAuthors, media.id, authorsData);
        replaceMediaRelations(tx, mangaGenre, media.id, genresData);

        return true;
    }

    function updateRedoHandler(currentState: MangaList, payload: RedoPayload, media: Manga): [MangaList, LogPayload] {
        if (!media.chapters) {
            throw rpcErrors.BAD_REQUEST({ message: "Cannot redo a manga without chapters" });
        }

        const newState = { ...currentState, redo: payload.redo };
        const logPayload = { oldValue: currentState.redo, newValue: payload.redo };

        newState.total = currentState.currentChapter + (payload.redo * media.chapters);

        return [newState, logPayload];
    }

    function updateStatusHandler(currentState: MangaList, payload: StatusPayload, media: Manga): [MangaList, LogPayload] {
        const newState = { ...currentState, status: payload.status };
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        if (payload.status === Status.COMPLETED) {
            if (media.chapters) {
                newState.total = media.chapters + (currentState.redo * media.chapters);
                newState.currentChapter = media.chapters;
            }
        }
        else if (payload.status === Status.PLANNED) {
            newState.redo = 0;
            newState.total = 0;
            newState.currentChapter = 0;
        }

        return [newState, logPayload];
    }

    function updateChapterHandler(currentState: MangaList, payload: ChapterPayload, media: Manga): [MangaList, LogPayload] {
        if (media.chapters && payload.currentChapter > media.chapters) {
            throw rpcErrors.BAD_REQUEST({ message: "Invalid chapter" });
        }

        const newState = {
            ...currentState,
            currentChapter: payload.currentChapter,
            status: media.chapters && payload.currentChapter === media.chapters ? Status.COMPLETED : currentState.status,
        };

        const logPayload = { oldValue: currentState.currentChapter, newValue: payload.currentChapter };

        newState.total = payload.currentChapter + (currentState.redo * (media.chapters ?? 0));

        return [newState, logPayload];
    }

    const baseMutations = createMediaMutations(definition, reads, {
        insertUserMedia,
        updateMediaWithDetails,
        handlers: {
            [UpdateType.REDO]: updateRedoHandler,
            [UpdateType.STATUS]: updateStatusHandler,
            [UpdateType.CHAPTER]: updateChapterHandler,
        },
        buildEditableUpdate: ({ imageCover: _cover, genres, ...fields }, media, resolvedCover) => ({
            mediaData: {
                ...fields,
                apiId: media.apiId,
                ...(resolvedCover ? { imageCover: resolvedCover } : {}),
            },
            genresData: genres === undefined
                ? undefined
                : uniqueBy(genres.map(genre => typeof genre === "string" ? { name: genre } : genre), (genre) => genre.name),
        }),
    });

    return {
        ...baseMutations,
        storeMediaWithDetails,
        updateMediaWithDetails,
        updateRedoHandler,
        updateStatusHandler,
        updateChapterHandler,
    };
}


export type MangaMutations = ReturnType<typeof createMangaMutations>;
