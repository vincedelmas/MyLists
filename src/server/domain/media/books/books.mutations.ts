import {sql} from "drizzle-orm";
import {uniqueBy} from "@/shared/utils/arrays-objects";
import {Status, UpdateType} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {LogPayload} from "@/server/types/user-updates.types";
import {saveImageFromUrl} from "@/server/core/images/image-saver";
import type {BooksReads} from "@/server/domain/media/books/books.reads";
import {books, booksAuthors, booksGenre, booksList} from "@/server/database/schema";
import {PagePayload, RedoPayload, StatusPayload} from "@/shared/types/user-media.types";
import {Book, BooksList, UpdateBooksWithDetails, UpsertBooksWithDetails} from "@/server/domain/media/books/books.types";
import {createBookSchema, type CreateBookPayload, type UpdateUserBookDetailsPayload} from "@/shared/schemas/books.schema";
import {
    BookServerDefinition,
    booksServerDefinition,
    isManualBookId,
    MANUAL_BOOK_ID_PREFIX,
} from "@/server/media-definitions/books.definition";
import {
    createMediaMutations,
    insertMediaRelations,
    replaceMediaRelations,
    updateMediaRecord,
    upsertMediaRecord,
} from "@/server/domain/media/base/media.mutations";


export const toBookEditionSnapshot = (media: Book) => {
    return {
        customTitle: media.name,
        customLanguage: media.language,
        customPublisher: media.publishers,
        customReleaseDate: media.releaseDate,
        customPages: Math.max(0, media.pages),
    };
};


function toAuthorsData(authors: string) {
    return uniqueBy(
        authors.split(",")
            .map(name => name.trim()).filter(Boolean)
            .map(name => ({ name })),
        author => author.name,
    );
}


export function createBooksMutations(
    reads: Pick<BooksReads, "findById" | "findUserMedia">,
    definition: BookServerDefinition = booksServerDefinition,
) {
    const { identity } = definition;

    function insertUserMedia(userId: number, media: Book, newStatus: Status) {
        const snapshot = toBookEditionSnapshot(media);
        const newTotal = (newStatus === Status.COMPLETED) ? snapshot.customPages : 0;

        const [newMedia] = getDbClient()
            .insert(booksList)
            .values({
                userId,
                total: newTotal,
                status: newStatus,
                mediaId: media.id,
                actualPage: newTotal,
                ...snapshot,
            })
            .returning()
            .all();

        return newMedia;
    }

    function storeMediaWithDetails({ mediaData, authorsData, genresData }: UpsertBooksWithDetails) {
        const tx = getDbClient();
        const mediaId = upsertMediaRecord(
            tx,
            books,
            mediaData,
            isManualBookId(mediaData.apiId) ? null : sql`datetime('now')`,
        );

        insertMediaRelations(tx, booksGenre, mediaId, genresData);
        insertMediaRelations(tx, booksAuthors, mediaId, authorsData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, authorsData, genresData }: UpdateBooksWithDetails) {
        const tx = getDbClient();
        const media = updateMediaRecord(
            tx,
            books,
            mediaData,
            isManualBookId(mediaData.apiId) ? null : sql`datetime('now')`,
        );

        if (!media) return false;

        replaceMediaRelations(tx, booksAuthors, media.id, authorsData);
        replaceMediaRelations(tx, booksGenre, media.id, genresData);

        return true;
    }

    async function prepareManualBook(input: CreateBookPayload) {
        const { imageCover: imageUrl, authors, genres, ...fields } = createBookSchema.parse(input);
        const imageCover = await saveImageFromUrl({ dirSaveName: identity.coverDirectory, imageUrl });

        if (imageCover === "default.jpg") {
            throw rpcErrors.VALIDATION_ERROR({
                data: { field: "imageCover" },
                message: "Could not download this cover. Choose another image.",
            });
        }

        return () => storeMediaWithDetails({
            authorsData: toAuthorsData(authors),
            genresData: genres.map(name => ({ name })),
            mediaData: {
                ...fields,
                imageCover,
                lockStatus: true,
                apiId: `${MANUAL_BOOK_ID_PREFIX}${crypto.randomUUID()}`,
            },
        });
    }

    function updateRedoHandler(currentState: BooksList, payload: RedoPayload, _media: Book): [BooksList, LogPayload] {
        const newState = { ...currentState, redo: payload.redo };
        const logPayload = { oldValue: currentState.redo, newValue: payload.redo };

        newState.total = (currentState.actualPage ?? 0) + (payload.redo * currentState.customPages);

        return [newState, logPayload];
    }

    function updateStatusHandler(currentState: BooksList, payload: StatusPayload, _media: Book): [BooksList, LogPayload] {
        const newState = { ...currentState, status: payload.status };
        const logPayload = { oldValue: currentState.status, newValue: payload.status };

        if (payload.status === Status.COMPLETED) {
            newState.total = currentState.customPages + (currentState.redo * currentState.customPages);
            newState.actualPage = currentState.customPages;
        }
        else if (payload.status === Status.PLANNED) {
            newState.redo = 0;
            newState.total = 0;
            newState.actualPage = 0;
        }

        return [newState, logPayload];
    }

    function updatePageHandler(currentState: BooksList, payload: PagePayload, _media: Book): [BooksList, LogPayload] {
        if (payload.actualPage > currentState.customPages) {
            throw rpcErrors.BAD_REQUEST({ message: "Invalid page" });
        }

        const newState = {
            ...currentState,
            actualPage: payload.actualPage,
            status: currentState.customPages > 0 && payload.actualPage === currentState.customPages
                ? Status.COMPLETED
                : currentState.status,
        };

        newState.total = payload.actualPage + (currentState.redo * currentState.customPages);

        return [newState, { oldValue: currentState.actualPage, newValue: payload.actualPage }];
    }

    const baseMutations = createMediaMutations(definition, reads, {
        insertUserMedia,
        updateMediaWithDetails,
        handlers: {
            [UpdateType.PAGE]: updatePageHandler,
            [UpdateType.REDO]: updateRedoHandler,
            [UpdateType.STATUS]: updateStatusHandler,
        },
        buildEditableUpdate: ({ imageCover: _cover, authors, ...fields }, media, resolvedCover) => ({
            mediaData: {
                ...fields,
                apiId: media.apiId,
                ...(resolvedCover ? { imageCover: resolvedCover } : {}),
            },
            authorsData: authors === undefined ? undefined : toAuthorsData(authors),
        }),
    });

    function updateUserCustomDetails(userId: number, payload: UpdateUserBookDetailsPayload) {
        const media = reads.findById(payload.mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const oldState = reads.findUserMedia(userId, payload.mediaId);
        if (!oldState) throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });

        let total = oldState.total;
        let actualPage = oldState.actualPage;

        if (payload.customPages !== oldState.customPages) {
            const currentPage = oldState.actualPage ?? 0;
            if (oldState.status !== Status.COMPLETED && oldState.status !== Status.PLANNED && currentPage > payload.customPages) {
                throw rpcErrors.VALIDATION_ERROR({
                    data: { field: "customPages" },
                    message: `Total pages cannot be less than your current page (${currentPage}).`,
                });
            }

            if (oldState.status === Status.COMPLETED) {
                actualPage = payload.customPages;
                total = payload.customPages * (1 + oldState.redo);
            }
            else if (oldState.status === Status.PLANNED) {
                actualPage = 0;
                total = 0;
            }
            else {
                total = currentPage + (oldState.redo * payload.customPages);
            }
        }

        const newState = baseMutations.updateUserMediaRow(userId, payload.mediaId, {
            total,
            actualPage,
            customTitle: payload.customTitle,
            customPages: payload.customPages,
            customLanguage: payload.customLanguage,
            customPublisher: payload.customPublisher,
            customReleaseDate: payload.customReleaseDate,
        });

        const delta = baseMutations.calculateDeltaStats(oldState, newState, media);

        return { media, newState, delta };
    }

    return {
        ...baseMutations,
        storeMediaWithDetails,
        updateMediaWithDetails,
        prepareManualBook,
        updateUserCustomDetails,
        updateRedoHandler,
        updatePageHandler,
        updateStatusHandler,
    };
}


export type BooksMutations = ReturnType<typeof createBooksMutations>;
