import {pick, uniqueBy} from "@/shared/utils/arrays-objects";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import {LogPayload} from "@/shared/types/user-updates.types";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {withTransaction} from "@/server/database/async-storage";
import {createMediaService} from "@/server/domain/media/base/media.service";
import {Manga, MangaList} from "@/server/domain/media/manga/manga.types";
import {MangaRepository} from "@/server/domain/media/manga/manga.repository";
import {createMediaEditPayloadSchema, type EditMediaDetailsPayloadByType} from "@/shared/schemas/media-details.schema";
import {ChapterPayload, RedoPayload, StatusPayload} from "@/shared/types/user-media.types";
import {mangaServerDefinition, MangaServerDefinition} from "@/server/media-definitions/manga.definition";


export function createMangaService(repository: MangaRepository, definition: MangaServerDefinition = mangaServerDefinition) {
    const { identity, service: servicePolicy } = definition;
    const editPayloadSchema = createMediaEditPayloadSchema(identity.mediaType, servicePolicy.editableFields);
    const service = createMediaService(repository, definition, {
        [UpdateType.REDO]: updateRedoHandler,
        [UpdateType.STATUS]: updateStatusHandler,
        [UpdateType.CHAPTER]: updateChapterHandler,
    });

    async function getMediaEditableFields(mediaId: number) {
        const { editableFields } = servicePolicy;

        const media = repository.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        return {
            editableFields,
            fields: pick(media, editableFields.filter(field => field !== "imageCover" && field !== "genres")),
        };
    }

    async function updateMediaEditableFields(mediaId: number, payload: EditMediaDetailsPayloadByType[typeof MediaType.MANGA]) {
        const { coverDirectory } = identity;
        payload = editPayloadSchema.parse(payload);

        const media = repository.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const { imageCover, genres, ...fields } = payload;
        const mediaData: Partial<Manga> & Pick<Manga, "apiId"> = { ...fields, apiId: media.apiId };

        if (imageCover) {
            mediaData.imageCover = await saveImageFromUrl({ dirSaveName: coverDirectory, imageUrl: imageCover });
        }

        const genresData = genres === undefined
            ? undefined
            : uniqueBy(genres.map(genre => typeof genre === "string" ? { name: genre } : genre), (genre) => genre.name);

        withTransaction(() => repository.updateMediaWithDetails({ mediaData, genresData }));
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

    return {
        ...service,
        getMediaEditableFields,
        updateMediaEditableFields,
        updateRedoHandler,
        updateStatusHandler,
        updateChapterHandler,
    };
}


export type MangaService = ReturnType<typeof createMangaService>;
