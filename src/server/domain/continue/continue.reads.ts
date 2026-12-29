import {MediaType, Status} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {getDbClient} from "@/server/database/async-storage";
import type {SelectedFieldsFlat} from "drizzle-orm/sqlite-core";
import type {ContinueSearch} from "@/shared/schemas/media-lists.schema";
import {and, asc, count, eq, inArray, like, not, or, sql} from "drizzle-orm";
import type {MediaListRowByType} from "@/server/domain/media/media-list.types";
import {createMediaSortOrder} from "@/server/domain/media/base/media-sorting.reads";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";


export type ContinueMediaType = Exclude<MediaType, typeof MediaType.MOVIES>;


type ContinueCommonFields = "mediaId" | "mediaName" | "imageCover" | "lastUpdated" | "addedAt";

type ContinueItem =
    | (Pick<MediaListRowByType[typeof MediaType.SERIES], ContinueCommonFields | "currentSeason" | "currentEpisode" | "epsPerSeason" | "duration"> & {
    mediaType: typeof MediaType.SERIES
})
    | (Pick<MediaListRowByType[typeof MediaType.ANIME], ContinueCommonFields | "currentSeason" | "currentEpisode" | "epsPerSeason" | "duration"> & {
    mediaType: typeof MediaType.ANIME
})
    | (Pick<MediaListRowByType[typeof MediaType.GAMES], ContinueCommonFields | "playtime" | "hltbMainTime"> & { mediaType: typeof MediaType.GAMES })
    | (Pick<MediaListRowByType[typeof MediaType.BOOKS], ContinueCommonFields | "actualPage" | "pages"> & { mediaType: typeof MediaType.BOOKS })
    | (Pick<MediaListRowByType[typeof MediaType.MANGA], ContinueCommonFields | "currentChapter" | "chapters"> & { mediaType: typeof MediaType.MANGA });


const getContinueSelection = (mediaType: ContinueMediaType): SelectedFieldsFlat => {
    switch (mediaType) {
        case MediaType.SERIES: {
            const { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, duration, epsPerSeason, currentSeason, currentEpisode } =
                getServerMediaDefinition(MediaType.SERIES).persistence.listQuery.selection;
            return { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, duration, epsPerSeason, currentSeason, currentEpisode };
        }
        case MediaType.ANIME: {
            const { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, duration, epsPerSeason, currentSeason, currentEpisode } =
                getServerMediaDefinition(MediaType.ANIME).persistence.listQuery.selection;
            return { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, duration, epsPerSeason, currentSeason, currentEpisode };
        }
        case MediaType.GAMES: {
            const { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, playtime, hltbMainTime } =
                getServerMediaDefinition(MediaType.GAMES).persistence.listQuery.selection;
            return { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, playtime: playtime!, hltbMainTime };
        }
        case MediaType.BOOKS: {
            const { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, pages, actualPage } =
                getServerMediaDefinition(MediaType.BOOKS).persistence.listQuery.selection;
            return { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, pages, actualPage };
        }
        case MediaType.MANGA: {
            const { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, chapters, currentChapter } =
                getServerMediaDefinition(MediaType.MANGA).persistence.listQuery.selection;
            return { mediaId, addedAt, mediaName, imageCover, customCover, lastUpdated, chapters, currentChapter };
        }
    }
};


interface ContinueItemsProps {
    userId: number;
    mediaTypes: ContinueMediaType[];
    data: Omit<ContinueSearch, "display"> & { preview?: boolean };
}


export const getItems = ({ userId, mediaTypes, data }: ContinueItemsProps) => {
    const { search, progress, activeTab, preview = false, page: requestedPage = 1, sorting = "modified_newest" } = data;

    const perPage = preview ? 5 : 12;
    const counts: Partial<Record<ContinueMediaType, number>> = {};

    const candidates = mediaTypes.map(mt => {
        const { persistence: { tables: { listTable, mediaTable }, continuePreviewCondition } } = getServerMediaDefinition(mt);

        const titleColumn = listTable.customTitle ?? mediaTable.name;
        const conditions: (ReturnType<typeof eq> | undefined)[] = [eq(listTable.userId, userId), eq(listTable.status, Status.IN_PROGRESS)];

        if (search) {
            const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
            const mediaNameMatch = like(mediaTable.name, pattern).append(sql` ESCAPE '\\'`);
            conditions.push(
                listTable.customTitle
                    ? or(like(listTable.customTitle, pattern).append(sql` ESCAPE '\\'`), mediaNameMatch)
                    : mediaNameMatch,
            );
        }

        if (!preview && progress === "ready") {
            conditions.push(continuePreviewCondition ? not(continuePreviewCondition) : sql`0`);
        }

        if ((preview || progress === "active") && continuePreviewCondition) {
            conditions.push(continuePreviewCondition);
        }

        counts[mt] = getDbClient()
            .select({ total: count() })
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(...conditions))
            .get()!.total;

        return getDbClient()
            .select({
                name: titleColumn,
                mediaId: listTable.mediaId,
                mediaType: sql<ContinueMediaType>`${mt}`.as("media_type"),
                addedAt: sql<number>`JULIANDAY(${listTable.addedAt})`.as("added_at"),
                updatedAt: sql<number>`JULIANDAY(COALESCE(${listTable.lastUpdated}, ${listTable.addedAt}))`.as("updated_at"),
            }).from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(...conditions))
            .$dynamic();
    });

    const selectedType = mediaTypes.find(type => type === activeTab);

    const totalItems = selectedType
        ? counts[selectedType]!
        : Object.values(counts).reduce((sum, value) => sum + value, 0);

    const totalPages = Math.ceil(totalItems / perPage);
    const page = Math.min(requestedPage, Math.max(1, totalPages));

    const pagination = { page, totalItems, totalPages };
    if (candidates.length === 0) {
        return {
            pagination,
            items: [] as ContinueItem[],
        };
    }

    const [firstCandidate, ...otherCandidates] = candidates;
    for (const next of otherCandidates) {
        firstCandidate.unionAll(next);
    }
    const combined = firstCandidate.as("continue_candidates");

    const sortColumns = {
        addedAt: combined.addedAt,
        lastUpdated: combined.updatedAt,
        title: sql`${combined.name} COLLATE NOCASE`,
    };

    const refs = getDbClient()
        .select()
        .from(combined)
        .where(selectedType ? eq(combined.mediaType, selectedType) : undefined)
        .orderBy(
            createMediaSortOrder(sorting, sortColumns),
            asc(combined.name), asc(combined.mediaType), asc(combined.mediaId),
        )
        .limit(perPage)
        .offset((page - 1) * perPage)
        .all();

    const groups = mediaTypes.map(mediaType => {
        const mediaIds = refs.filter(ref => ref.mediaType === mediaType).map(ref => ref.mediaId);
        if (mediaIds.length === 0) return [];

        const { persistence: { tables: { listTable, mediaTable } } } = getServerMediaDefinition(mediaType);

        const items = getDbClient()
            .select(getContinueSelection(mediaType))
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(eq(listTable.userId, userId), inArray(listTable.mediaId, mediaIds)))
            .all();

        return items.map((item) => {
            const { customCover, ...rest } = item as { customCover: string | null; imageCover: string };
            return {
                ...rest,
                mediaType,
                imageCover: customCover ?? rest.imageCover,
            };
        }) as ContinueItem[];
    });

    const byKey = new Map(groups.flat().map(item => [toItemKey(item), item]));

    return {
        pagination,
        items: refs.map(ref => byKey.get(toItemKey(ref))!),
    };
};


export const getItem = (userId: number, mediaType: ContinueMediaType, mediaId: number): ContinueItem | null => {
    const { persistence: { tables: { listTable, mediaTable } } } = getServerMediaDefinition(mediaType);

    const item = getDbClient()
        .select(getContinueSelection(mediaType))
        .from(listTable)
        .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
        .where(and(
            eq(listTable.userId, userId),
            eq(listTable.mediaId, mediaId),
            eq(listTable.status, Status.IN_PROGRESS),
        ))
        .get();

    if (!item) return null;

    const { customCover, ...rest } = item as { customCover: string | null; imageCover: string };
    return { ...rest, mediaType, imageCover: customCover ?? rest.imageCover } as ContinueItem;
};
