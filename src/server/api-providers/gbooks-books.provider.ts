import {ApiProviderType} from "@/shared/utils/enums";
import type {GBooksApi} from "@/server/api-providers/api/gbooks.api";
import {ExternalMediaProvider} from "@/server/api-providers/interfaces.types";
import {UpsertBooksWithDetails} from "@/server/domain/media/books/books.types";
import {booksServerDefinition} from "@/server/domain/media/books/books.definition";
import {gBooksTransformer} from "@/server/api-providers/transformers/gbook.transformer";


export const createGBooksBooksProvider = (gBooks: GBooksApi): ExternalMediaProvider<UpsertBooksWithDetails> => {
    const transformOptions = {
        ...booksServerDefinition.identity,
        defaultPages: booksServerDefinition.ingestion.defaultPages,
    };

    return {
        async search(query: string, page = 1, advancedFilters) {
            const bookFilters = advancedFilters?.provider === ApiProviderType.BOOKS
                ? advancedFilters
                : undefined;

            const raw = await gBooks.search(query, page, bookFilters);
            return gBooksTransformer.transformSearchResults(raw, transformOptions);
        },

        async getDetails(apiId: string) {
            const raw = await gBooks.getBooksDetails(apiId);
            return gBooksTransformer.transformDetailsResults(raw, transformOptions);
        },
    };
};
