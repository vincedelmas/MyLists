import {Status} from "@/lib/utils/enums";
import {isNotNull, ne, sql} from "drizzle-orm";
import {defineMediaStatistics} from "@/lib/server/domain/media/base/base.statistics";
import {mangaServerDefinition, MangaServerDefinition} from "@/lib/media-definitions/manga/manga.definition.server";


export const createMangaStatistics = (definition: MangaServerDefinition = mangaServerDefinition) => {
    const { mediaTable, listTable } = definition.repository.tables;
    const filters = [ne(listTable.status, Status.PLANNED), isNotNull(mediaTable.chapters)];

    return defineMediaStatistics({
        definition,
        calculateSpecific: async ({ queries, userId }) => {
            const [avgDuration, durationDistrib] = await Promise.all([
                queries.computeAverage(sql`${mediaTable.chapters}`, filters, { userId }),
                queries.computeFixedBucketDistribution({
                    userId,
                    binWidth: 50,
                    extraFilters: filters,
                    bucketExpr: sql<number>`floor(${mediaTable.chapters} / 50.0) * 50`,
                }),
            ]);

            return { avgDuration, durationDistrib };
        },
    });
};


export type MangaStatistics = ReturnType<typeof createMangaStatistics>;
