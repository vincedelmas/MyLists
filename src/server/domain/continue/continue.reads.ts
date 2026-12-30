import {Status} from "@/shared/utils/enums";
import {toItemKey} from "@/shared/utils/media/item-key";
import {getDbClient} from "@/server/database/async-storage";
import type {SelectedFieldsFlat} from "drizzle-orm/sqlite-core";
import type {ContinueSearch} from "@/shared/schemas/media-lists.schema";
import {and, asc, count, eq, inArray, like, not, or, sql} from "drizzle-orm";
import type {SelectResultFields} from "drizzle-orm/query-builders/select.types";
import {createMediaSortOrder} from "@/server/domain/media/base/media-sorting.reads";
import type {ContinueMediaType} from "@/shared/media-definitions/definition.registry";
import {getMediaModule, type MediaDefinitionFor} from "@/server/domain/media/media.registries";


type ContinueExtraFieldsFor<T extends ContinueMediaType> = SelectResultFields<
    MediaDefinitionFor<T>["persistence"]["continue"]["selectionExtras"]
>;


type ContinueItem = {
    [T in ContinueMediaType]: {
    mediaType: T;
    mediaId: number;
    mediaName: string;
    imageCover: string;
    addedAt: string | null;
    lastUpdated: string | null;
} & ContinueExtraFieldsFor<T>;
}[ContinueMediaType];


const getContinueSelection = (mediaType: ContinueMediaType): SelectedFieldsFlat => {
    const { tables: { listTable, mediaTable }, expressions, continue: continueDef } = getMediaModule(mediaType).definition.persistence;

    return {
        mediaId: listTable.mediaId,
        addedAt: listTable.addedAt,
        mediaName: expressions.listTitle,
        imageCover: mediaTable.imageCover,
        customCover: listTable.customCover,
        lastUpdated: listTable.lastUpdated,
        ...continueDef.selectionExtras,
    };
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
        const {
            expressions,
            tables: { listTable, mediaTable },
            continue: { previewCondition },
        } = getMediaModule(mt).definition.persistence;

        const conditions: (ReturnType<typeof eq> | undefined)[] = [eq(listTable.userId, userId), eq(listTable.status, Status.IN_PROGRESS)];

        if (search) {
            const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
            const matches = expressions.titleSearchColumns.map(col => like(col, pattern).append(sql` ESCAPE '\\'`));
            conditions.push(matches.length > 1 ? or(...matches) : matches[0]);
        }

        if (!preview && progress === "ready") {
            conditions.push(previewCondition ? not(previewCondition) : sql`0`);
        }

        if ((preview || progress === "active") && previewCondition) {
            conditions.push(previewCondition);
        }

        counts[mt] = getDbClient()
            .select({ total: count() })
            .from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(...conditions))
            .get()!.total;

        return getDbClient()
            .select({
                name: expressions.listTitle,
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
        ).limit(perPage)
        .offset((page - 1) * perPage)
        .all();

    const groups = mediaTypes.map(mediaType => {
        const mediaIds = refs.filter(ref => ref.mediaType === mediaType).map(ref => ref.mediaId);
        if (mediaIds.length === 0) return [];

        const { tables: { listTable, mediaTable } } = getMediaModule(mediaType).definition.persistence;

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
    const { tables: { listTable, mediaTable } } = getMediaModule(mediaType).definition.persistence;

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
