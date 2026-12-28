import {eq, getTableColumns} from "drizzle-orm";
import {pick} from "@/shared/utils/arrays-objects";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import {getDbClient} from "@/server/database/async-storage";
import {AddedMediaDetails} from "@/shared/types/media-common.types";
import {Book} from "@/server/domain/media/books/books.types";
import {books, booksAuthors, booksGenre} from "@/server/database/schema";
import {createMediaReads} from "@/server/domain/media/base/media.reads";
import {namedRelationArray} from "@/server/domain/media/base/media-relations.reads";
import {BookServerDefinition, booksServerDefinition, isManualBookId} from "@/server/media-definitions/books.definition";


export function createBooksReads(definition: BookServerDefinition = booksServerDefinition) {
    const { attribution, service: servicePolicy } = definition;

    function findAllAssociatedDetails(mediaId: number) {
        const details = getDbClient()
            .select({
                ...getTableColumns(books),
                genres: namedRelationArray(booksGenre, books.id),
                authors: namedRelationArray(booksAuthors, books.id),
            }).from(books)
            .where(eq(books.id, mediaId))
            .get();

        if (!details) return;

        const providerData: AddedMediaDetails["providerData"] = isManualBookId(details.apiId)
            ? null
            : {
                name: attribution.name,
                url: `${attribution.mediaUrl}${details.apiId}`,
            };

        return {
            ...details,
            providerData,
        } satisfies Book & AddedMediaDetails;
    }

    const baseReads = createMediaReads(definition, { findAllAssociatedDetails });

    function getMediaEditableFields(mediaId: number) {
        const { editableFields } = servicePolicy;
        const formFields = editableFields.filter(field => field !== "imageCover");
        const media = findAllAssociatedDetails(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const values = {
            ...media,
            authors: media.authors.map(author => author.name).join(","),
        };

        return { fields: pick(values, formFields), editableFields };
    }

    return {
        ...baseReads,
        findAllAssociatedDetails,
        getMediaEditableFields,
    };
}


export type BooksReads = ReturnType<typeof createBooksReads>;
