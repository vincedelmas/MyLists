import {ApiProviderType, MediaType, Status} from "@/shared/utils/enums";
import type {BooksReads} from "@/server/domain/media/books/books.reads";
import {isManualBookId} from "@/server/domain/media/books/books.definition";
import type {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import type {UpsertBooksWithDetails} from "@/server/domain/media/books/books.types";
import {booksImportPayloadSchema} from "@/server/domain/imports/media-import.schemas";
import type {MediaIngestionService} from "@/server/api-providers/media-ingestion.service";
import {createMediaMatcher, filterImportCandidates} from "@/server/domain/imports/media.matcher";
import {type BooksMutations, toBookEditionSnapshot} from "@/server/domain/media/books/books.mutations";


export const createBooksMatcher = (
    books: {
        mutations: Pick<BooksMutations, "bulkInsertUserMedia">;
        reads: Pick<BooksReads, "findById" | "findByApiIds" | "findByNames">;
    },
    booksProvider: ExternalMediaProvider<UpsertBooksWithDetails>,
    booksIngestion: MediaIngestionService,
) => {
    return createMediaMatcher({
        mediaLabel: "Book",
        reads: books.reads,
        mutations: books.mutations,
        apiProvider: ApiProviderType.BOOKS,
        resolveExternal: async (item) => {
            if (item.externalApiId && isManualBookId(item.externalApiId)) {
                return { statusReason: "This manually added book is no longer available." };
            }

            if (item.externalApiSource === ApiProviderType.BOOKS && item.externalApiId) {
                return { mediaId: await booksIngestion.storeFromExternal(item.externalApiId, false) };
            }

            const isbn: string | undefined = item.payload.isbn;
            if (isbn) {
                const isbnResults = await booksProvider.search("", 1, { provider: ApiProviderType.BOOKS, isbn });
                const isbnCandidates = isbnResults.data.filter(candidate => candidate.itemType === MediaType.BOOKS);

                if (isbnCandidates.length > 0) {
                    return { mediaId: await booksIngestion.storeFromExternal(isbnCandidates[0].id, true) };
                }

                if (!item.name) {
                    return { statusReason: `No Google Books match found for ISBN ${isbn}` };
                }
            }

            if (!item.name) return { statusReason: "Book API match not found" };

            const searchResults = await booksProvider.search(item.name);
            const candidates = filterImportCandidates(searchResults.data, MediaType.BOOKS, item.releaseDate);

            if (candidates.length === 0) return { statusReason: "Book API match not found" };
            if (candidates.length > 1) return { statusReason: "Book API match is ambiguous" };

            return { mediaId: await booksIngestion.storeFromExternal(candidates[0].id, true) };
        },
        toRow: (userId, { item, mediaId }) => {
            const { isbn: _isbn, ...payload } = booksImportPayloadSchema.parse(item.payload);

            const media = books.reads.findById(mediaId);
            if (!media) {
                throw new Error(`Matched book media ${mediaId} does not exist`);
            }

            const snapshot = toBookEditionSnapshot(media);

            const customTitle = payload.customTitle ?? snapshot.customTitle;
            const customPages = payload.customPages ?? snapshot.customPages;

            const customLanguage = payload.customLanguage !== undefined ? payload.customLanguage : snapshot.customLanguage;
            const customPublisher = payload.customPublisher !== undefined ? payload.customPublisher : snapshot.customPublisher;
            const customReleaseDate = payload.customReleaseDate !== undefined ? payload.customReleaseDate : snapshot.customReleaseDate;

            let total = payload.total;
            const redo = payload.status === Status.PLANNED ? 0 : (payload.redo ?? 0);

            const actualPage = payload.actualPage === undefined
                ? payload.status === Status.COMPLETED ? customPages : 0
                : payload.actualPage;

            if (total === undefined) {
                if (payload.status === Status.COMPLETED) total = customPages * (1 + redo);
                else if (payload.status === Status.PLANNED) total = 0;
                else total = (actualPage ?? 0) + redo * customPages;
            }

            return {
                ...payload,
                redo,
                total,
                userId,
                mediaId,
                actualPage,
                customTitle,
                customPages,
                customLanguage,
                customPublisher,
                customReleaseDate,
            };
        },
    });
}
