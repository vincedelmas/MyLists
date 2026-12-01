import {Status} from "@/lib/utils/enums";
import {eq, getTableColumns, sql} from "drizzle-orm";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AddedMediaDetails} from "@/lib/types/media-common.types";
import {createMediaQueries} from "@/lib/server/domain/media/base/media.queries";
import {books, booksAuthors, booksGenre, booksList} from "@/lib/server/database/schema";
import {mediaRelationArray} from "@/lib/server/domain/media/base/media-relations.queries";
import {Book, InsertBooksWithDetails, UpdateBooksWithDetails} from "@/lib/server/domain/media/books/books.types";
import {reconcileBookCurationOnCoverUpdated} from "@/lib/server/domain/maintenance/book-curation-reconciliation";
import {isManualBookId, BookServerDefinition, booksServerDefinition} from "@/lib/media-definitions/books/book.definition.server";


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
                genres: mediaRelationArray(booksGenre, books.id, { id: booksGenre.id, name: booksGenre.name }, booksGenre.id),
                authors: mediaRelationArray(booksAuthors, books.id, { id: booksAuthors.id, name: booksAuthors.name }, booksAuthors.id),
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

    function storeMediaWithDetails({ mediaData, authorsData, genresData }: InsertBooksWithDetails) {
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

        if (genresData && genresData.length > 0) {
            tx.insert(booksGenre)
                .values(genresData.map(genre => ({ mediaId, ...genre })))
                .onConflictDoNothing()
                .run();
        }

        if (authorsData && authorsData.length > 0) {
            const authorsToAdd = authorsData.map(a => ({ mediaId, ...a }));
            tx.insert(booksAuthors)
                .values(authorsToAdd)
                .onConflictDoNothing()
                .run();
        }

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

        if (mediaData.imageCover && mediaData.imageCover !== "default.jpg") {
            reconcileBookCurationOnCoverUpdated(mediaId);
        }

        if (authorsData !== undefined) {
            tx.delete(booksAuthors).where(eq(booksAuthors.mediaId, mediaId)).run();
            if (authorsData.length > 0) {
                tx.insert(booksAuthors).values(authorsData.map(author => ({ mediaId, ...author }))).onConflictDoNothing().run();
            }
        }

        if (genresData !== undefined) {
            tx.delete(booksGenre).where(eq(booksGenre.mediaId, mediaId)).run();
            if (genresData.length > 0) {
                tx.insert(booksGenre).values(genresData.map(genre => ({ mediaId, ...genre }))).onConflictDoNothing().run();
            }
        }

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
