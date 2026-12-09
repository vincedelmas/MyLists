import {ne, sql} from "drizzle-orm";
import {Status} from "@/lib/utils/enums";
import {defineMediaStatistics} from "@/lib/server/domain/media/base/base.statistics";
import {BookServerDefinition, booksServerDefinition} from "@/lib/media-definitions/books/book.definition.server";


export const createBooksStatistics = (definition: BookServerDefinition = booksServerDefinition) => {
    const { listTable } = definition.repository.tables;
    const filters = [ne(listTable.status, Status.PLANNED)];

    return defineMediaStatistics({
        definition,
        calculateSpecific: async ({ queries, userId }) => {
            const [avgDuration, durationDistrib] = await Promise.all([
                queries.computeAverage(sql`${listTable.customPages}`, filters, { joinMedia: false, userId }),
                queries.computeFixedBucketDistribution({
                    userId,
                    binWidth: 100,
                    joinMedia: false,
                    extraFilters: filters,
                    bucketExpr: sql<number>`floor(${listTable.customPages} / 100.0) * 100`,
                }),
            ]);

            return { avgDuration, durationDistrib };
        },
    });
};


export type BooksStatistics = ReturnType<typeof createBooksStatistics>;
