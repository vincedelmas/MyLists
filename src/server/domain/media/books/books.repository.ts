import {Status} from "@/shared/utils/enums";
import {eq, getTableColumns, sql} from "drizzle-orm";
import {getDbClient} from "@/server/database/async-storage";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import {createMediaQueries} from "@/server/domain/media/base/media.queries";
import {books, booksAuthors, booksGenre, booksList} from "@/server/database/schema";
import {insertMediaRelations, namedRelationArray, replaceMediaRelations} from "@/server/domain/media/base/media-relations.queries";
import {Book, UpdateBooksWithDetails, UpsertBooksWithDetails} from "@/server/domain/media/books/books.types";
import {isManualBookId, BookServerDefinition, booksServerDefinition} from "@/server/media-definitions/books.definition";


export const toBookEditionSnapshot = (media: Book) => {
    return {
        customTitle: media.name,
        customLanguage: media.language,
        customPublisher: media.publishers,
        customReleaseDate: media.releaseDate,
        customPages: Math.max(0, media.pages),
    };
};


export const createBooksRepository = (definition: BookServerDefinition = booksServerDefinition) => {
    const { attribution } = definition;
    const queries = createMediaQueries(definition);

    function addMediaToUserList(userId: number, media: Book, newStatus: Status) {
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
            }).returning()
            .all();

        return newMedia;
    }

    async function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(books),
                genres: namedRelationArray(booksGenre, books.id),
                authors: namedRelationArray(booksAuthors, books.id),
            }).from(books)
            .where(eq(books.id, mediaId))
            .get();

        if (!details) return;

        const result = {
            ...details,
            providerData: isManualBookId(details.apiId)
                ? null
                : {
                    name: attribution.name,
                    url: `${attribution.mediaUrl}${details.apiId}`,
                },
        } satisfies Book & AddedMediaDetails;

        return result;
    }

    function storeMediaWithDetails({ mediaData, authorsData, genresData }: UpsertBooksWithDetails) {
        const tx = getDbClient();

        const [media] = tx
            .insert(books)
            .values({
                ...mediaData,
                lastApiUpdate: isManualBookId(mediaData.apiId) ? null : sql`datetime('now')`,
            })
            .onConflictDoUpdate({
                target: books.apiId,
                set: { lastApiUpdate: sql`datetime('now')` },
            })
            .returning().all();

        const mediaId = media.id;
        insertMediaRelations(tx, booksGenre, mediaId, genresData);
        insertMediaRelations(tx, booksAuthors, mediaId, authorsData);

        return mediaId;
    }

    function updateMediaWithDetails({ mediaData, authorsData, genresData }: UpdateBooksWithDetails) {
        const tx = getDbClient();

        const media = tx
            .update(books)
            .set({
                ...mediaData,
                lastApiUpdate: isManualBookId(mediaData.apiId) ? null : sql`datetime('now')`,
                imageCover: mediaData.imageCover === "default.jpg" ? undefined : mediaData.imageCover,
            }).where(eq(books.apiId, mediaData.apiId))
            .returning({ id: books.id }).get();

        if (!media) return false;
        const mediaId = media.id;
        replaceMediaRelations(tx, booksAuthors, mediaId, authorsData);
        replaceMediaRelations(tx, booksGenre, mediaId, genresData);

        return true;
    }

    return {
        ...queries,
        addMediaToUserList,
        storeMediaWithDetails,
        updateMediaWithDetails,
        findAllAssociatedDetails,
    };
};


export type BooksRepository = ReturnType<typeof createBooksRepository>;
