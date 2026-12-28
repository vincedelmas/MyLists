import {getDbClient} from "@/server/database/async-storage";
import {MediaType, PrivacyType} from "@/shared/utils/enums";
import {formatMonthYear} from "@/shared/utils/formatting/date";
import {paginate, resolveSorting} from "@/server/database/pagination";
import {ALL_MEDIA_TYPES} from "@/shared/media-definitions/definition.registry";
import type {AdminListsSearch, SearchType} from "@/shared/schemas/admin.schema";
import {asc, count, countDistinct, desc, eq, gte, like, or, sql} from "drizzle-orm";
import {getServerMediaDefinition} from "@/server/media-definitions/definition.registry";
import * as collectionReads from "@/server/domain/collections/collections.reads";
import {collectionItems, collections, dynamicLists, user, userMediaUpdate} from "@/server/database/schema";


const getMonthlyMediaAdded = (windowStart: string) => {
    return ALL_MEDIA_TYPES.flatMap((mediaType) => {
        const { listTable } = getServerMediaDefinition(mediaType).persistence.tables;
        const monthExpr = sql<string>`strftime('%Y-%m', ${listTable.addedAt})`;

        return getDbClient()
            .select({ month: monthExpr.as("month"), count: count().as("count") })
            .from(listTable)
            .where(gte(listTable.addedAt, windowStart))
            .groupBy(monthExpr)
            .all()
            .map((row) => ({ mediaType, month: row.month, count: Number(row.count) }));
    });
};


const getMonthlyMediaUpdates = (windowStart: string) => {
    const monthExpr = sql<string>`strftime('%Y-%m', ${userMediaUpdate.timestamp})`;

    return getDbClient()
        .select({
            month: monthExpr.as("month"),
            mediaType: userMediaUpdate.mediaType,
            count: count().as("count"),
        })
        .from(userMediaUpdate)
        .where(gte(userMediaUpdate.timestamp, windowStart))
        .groupBy(monthExpr, userMediaUpdate.mediaType)
        .all()
        .map((row) => ({ mediaType: row.mediaType, month: row.month, count: Number(row.count) }));
};


const getMonthlyActiveMediaUsers = (windowStart: string) => {
    const unionParts = [
        sql`SELECT strftime('%Y-%m', ${userMediaUpdate.timestamp}) AS month, ${userMediaUpdate.userId} AS user_id
            FROM ${userMediaUpdate}
            WHERE ${userMediaUpdate.timestamp} >= ${windowStart}`,
        ...ALL_MEDIA_TYPES.map((mediaType) => {
            const { listTable } = getServerMediaDefinition(mediaType).persistence.tables;
            return sql`SELECT strftime('%Y-%m', ${listTable.addedAt}) AS month, ${listTable.userId} AS user_id
                FROM ${listTable}
                WHERE ${listTable.addedAt} >= ${windowStart}`;
        }),
    ];

    const results = getDbClient().all<{ month: string; users: number }>(sql`
        SELECT month, COUNT(*) AS users
        FROM (${sql.join(unionParts, sql` UNION `)})
        GROUP BY month
    `);

    return results.map((row) => ({ month: row.month, users: Number(row.users) }));
};


const getCollectionsOverview = () => {
    const currentMonthStart = sql`datetime('now', 'start of month')`;
    const previousMonthStart = sql`datetime('now', '-1 month', 'start of month')`;

    const result = getDbClient()
        .select({
            total: count(collections.id).as("total"),
            uniqueOwners: countDistinct(collections.ownerId).as("uniqueOwners"),
            totalViews: sql<number>`coalesce(sum(${collections.viewCount}), 0)`.as("totalViews"),
            totalLikes: sql<number>`coalesce(sum(${collections.likeCount}), 0)`.as("totalLikes"),
            totalCopies: sql<number>`coalesce(sum(${collections.copiedCount}), 0)`.as("totalCopies"),
            publicCount: sql<number>`sum(case when ${collections.privacy} = ${PrivacyType.PUBLIC} then 1 else 0 end)`.as("publicCount"),
            privateCount: sql<number>`sum(case when ${collections.privacy} = ${PrivacyType.PRIVATE} then 1 else 0 end)`.as("privateCount"),
            restrictedCount: sql<number>`sum(case when ${collections.privacy} = ${PrivacyType.RESTRICTED} then 1 else 0 end)`.as("restrictedCount"),
            createdThisMonth: sql<number>`sum(case when ${collections.createdAt} >= ${currentMonthStart} then 1 else 0 end)`.as("createdThisMonth"),
            createdPreviousMonth: sql<number>`sum(case
                when ${collections.createdAt} >= ${previousMonthStart}
                and ${collections.createdAt} < ${currentMonthStart}
                then 1 else 0 end
            )`.as("createdPreviousMonth"),
        })
        .from(collections)
        .get();

    const mediaCounts = getDbClient()
        .select({
            mediaType: collectionItems.mediaType,
            count: countDistinct(collectionItems.collectionId),
        })
        .from(collectionItems)
        .groupBy(collectionItems.mediaType)
        .all();

    return {
        total: result?.total ?? 0,
        totalViews: result?.totalViews ?? 0,
        totalLikes: result?.totalLikes ?? 0,
        totalCopies: result?.totalCopies ?? 0,
        uniqueOwners: result?.uniqueOwners ?? 0,
        createdThisMonth: result?.createdThisMonth ?? 0,
        createdPreviousMonth: result?.createdPreviousMonth ?? 0,
        collectionsPerPrivacy: [
            { privacy: PrivacyType.PUBLIC, count: result?.publicCount ?? 0 },
            { privacy: PrivacyType.PRIVATE, count: result?.privateCount ?? 0 },
            { privacy: PrivacyType.RESTRICTED, count: result?.restrictedCount ?? 0 },
        ],
        collectionsPerMediaType: ALL_MEDIA_TYPES.map(mediaType => ({
            mediaType,
            count: mediaCounts.find(entry => entry.mediaType === mediaType)?.count ?? 0,
        })),
    };
};


const getListsCreatedPerMonth = () => {
    const results = getDbClient()
        .all<{ month: string; collections: number; dynamicLists: number }>(sql`
            SELECT
                month,
                sum(collections) as collections,
                sum(dynamicLists) as dynamicLists
            FROM (
                SELECT
                    strftime('%Y-%m', ${collections.createdAt}) as month,
                    count(*) as collections,
                    0 as dynamicLists
                FROM ${collections} GROUP BY month
                UNION ALL
                SELECT
                    strftime('%Y-%m', ${dynamicLists.createdAt}) as month,
                    0 as collections,
                    count(*) as dynamicLists
                FROM ${dynamicLists} GROUP BY month
            ) GROUP BY month
            ORDER BY month ASC
        `);

    return results.map((row) => ({
        collections: Number(row.collections),
        dynamicLists: Number(row.dynamicLists),
        month: formatMonthYear(row.month),
    }));
};


const getDynamicListsOverview = () => {
    const result = getDbClient().select({
        total: count(),
        uniqueOwners: countDistinct(dynamicLists.userId),
        createdThisMonth: sql<number>`coalesce(sum(case when ${dynamicLists.createdAt} >= datetime('now', 'start of month') then 1 else 0 end), 0)`,
        createdPreviousMonth: sql<number>`coalesce(sum(case when ${dynamicLists.createdAt} >= datetime('now', '-1 month', 'start of month')
            and ${dynamicLists.createdAt} < datetime('now', 'start of month') then 1 else 0 end), 0)`,
    }).from(dynamicLists).get()!;

    const mediaCounts = getDbClient().all<{ mediaType: MediaType; count: number }>(sql`
        SELECT media.value as mediaType, count(*) as count
        FROM ${dynamicLists}, json_each(case
            when json_extract(${dynamicLists.spec}, '$.mediaTypes') = 'all' then ${JSON.stringify(ALL_MEDIA_TYPES)}
            else json_extract(${dynamicLists.spec}, '$.mediaTypes') end) media
        GROUP BY media.value
    `);

    return {
        ...result,
        perMediaType: ALL_MEDIA_TYPES.map(mt => ({ mediaType: mt, count: mediaCounts.find(e => e.mediaType === mt)?.count ?? 0 })),
    };
};


const getPaginatedDynamicLists = (data: SearchType) => {
    const search = data.search?.trim();
    const title = sql<string>`json_extract(${dynamicLists.spec}, '$.title')`;

    const where = search
        ? or(like(title, `%${search}%`), like(user.name, `%${search}%`))
        : undefined;

    const sorting = resolveSorting(
        data.sorting,
        ["id", "title", "ownerName", "privacy", "createdAt"] as const,
        "createdAt",
    );

    const orderColumn = {
        id: dynamicLists.id,
        title,
        ownerName: user.name,
        privacy: user.privacy,
        createdAt: dynamicLists.createdAt,
    }[sorting];

    return paginate({
        page: data.page,
        defaultPerPage: 12,
        perPage: data.perPage,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(dynamicLists)
                .innerJoin(user, eq(user.id, dynamicLists.userId))
                .where(where)
                .get()!.count;
        },
        getItems: ({ limit, offset }) => {
            const rows = getDbClient()
                .select({
                    id: dynamicLists.id,
                    ownerName: user.name,
                    privacy: user.privacy,
                    spec: dynamicLists.spec,
                    createdAt: dynamicLists.createdAt,
                })
                .from(dynamicLists)
                .innerJoin(user, eq(user.id, dynamicLists.userId))
                .where(where)
                .orderBy(data.sortDesc === false ? asc(orderColumn) : desc(orderColumn), desc(dynamicLists.id))
                .limit(limit)
                .offset(offset)
                .all();

            return rows.map(({ spec, ...row }) => ({
                ...row,
                viewCount: null,
                likeCount: null,
                itemsCount: null,
                copiedCount: null,
                title: spec.title,
                mediaTypes: spec.mediaTypes === "all" ? [...ALL_MEDIA_TYPES] : spec.mediaTypes,
            }));
        },
    });
};


const getPaginatedCollections = (data: SearchType) => {
    const sortDesc = data.sortDesc ?? true;
    const search = data.search?.trim() ?? "";

    const allowedSorts = ["id", "title", "createdAt", "privacy", "viewCount", "likeCount", "copiedCount", "ownerName"] as const;
    const sorting = resolveSorting(data.sorting, allowedSorts, "createdAt");

    const searchCondition = search
        ? or(like(collections.title, `%${search}%`), like(user.name, `%${search}%`))
        : undefined;

    const orderColumn = {
        id: collections.id,
        title: collections.title,
        privacy: collections.privacy,
        viewCount: collections.viewCount,
        likeCount: collections.likeCount,
        copiedCount: collections.copiedCount,
        ownerName: user.name,
        createdAt: collections.createdAt,
    }[sorting];

    return paginate({
        page: data.page,
        defaultPerPage: 12,
        perPage: data.perPage,
        getTotal: () => {
            return getDbClient()
                .select({ count: count() })
                .from(collections)
                .innerJoin(user, eq(user.id, collections.ownerId))
                .where(searchCondition)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return getDbClient()
                .select({
                    id: collections.id,
                    ownerName: user.name,
                    title: collections.title,
                    privacy: collections.privacy,
                    viewCount: collections.viewCount,
                    likeCount: collections.likeCount,
                    createdAt: collections.createdAt,
                    copiedCount: collections.copiedCount,
                    mediaTypes: collectionReads.getCollectionMediaTypesSelection(),
                    itemsCount: sql<number>`(
                        SELECT COUNT(*)
                        FROM collection_items
                        WHERE collection_items.collection_id = ${collections.id}
                    )`.as("itemsCount"),
                })
                .from(collections)
                .innerJoin(user, eq(user.id, collections.ownerId))
                .where(searchCondition)
                .orderBy(sortDesc ? desc(orderColumn) : asc(orderColumn))
                .offset(offset)
                .limit(limit)
                .all();
        },
    });
};


export const getMediaOverview = () => {
    const now = new Date();
    const months = Array.from({ length: 12 }, (_v, idx) => {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + idx, 1));
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    });

    const windowStart = `${months[0]}-01`;
    const currentMonth = months[11];
    const previousMonth = months[10];

    const addedRows = getMonthlyMediaAdded(windowStart);
    const updateRows = getMonthlyMediaUpdates(windowStart);
    const activeUserRows = getMonthlyActiveMediaUsers(`${previousMonth}-01`);

    const addedMap = new Map(addedRows.map(r => [`${r.month}|${r.mediaType}`, r.count]));
    const updatesMap = new Map(updateRows.map(r => [`${r.month}|${r.mediaType}`, r.count]));
    const activeUsersMap = new Map(activeUserRows.map(r => [r.month, r.users]));

    const monthlyAdded = months.flatMap(month => {
        const label = formatMonthYear(month);
        return ALL_MEDIA_TYPES.map(mediaType => ({ month: label, mediaType, count: addedMap.get(`${month}|${mediaType}`) ?? 0 }));
    });
    const monthlyUpdates = months.flatMap(month => {
        const label = formatMonthYear(month);
        return ALL_MEDIA_TYPES.map(mediaType => ({ month: label, mediaType, count: updatesMap.get(`${month}|${mediaType}`) ?? 0 }));
    });

    const sumMonth = (rows: Array<{ month: string; count: number }>, month: string) => {
        return rows.reduce((sum, r) => (r.month === month ? sum + r.count : sum), 0);
    };

    const totalUpdates12m = updateRows.reduce((sum, r) => sum + r.count, 0);
    const activeMonths = Math.max(1, new Set(updateRows.map(r => r.month)).size);

    return {
        previousMonthLabel: formatMonthYear(previousMonth),
        summary: {
            addedThisMonth: sumMonth(addedRows, currentMonth),
            addedLastMonth: sumMonth(addedRows, previousMonth),
            updatesThisMonth: sumMonth(updateRows, currentMonth),
            updatesLastMonth: sumMonth(updateRows, previousMonth),
            activeMediaUsersThisMonth: activeUsersMap.get(currentMonth) ?? 0,
            activeMediaUsersLastMonth: activeUsersMap.get(previousMonth) ?? 0,
            avgMonthlyUpdates: Math.round(totalUpdates12m / activeMonths),
        },
        monthlyAdded,
        monthlyUpdates,
    };
};


export const getListsOverview = () => {
    const overview = getCollectionsOverview();
    const dynamicLists = getDynamicListsOverview();
    const createdPerMonth = getListsCreatedPerMonth();

    return {
        createdPerMonth,
        totalViews: overview.totalViews,
        totalLikes: overview.totalLikes,
        totalCollections: overview.total,
        totalCopies: overview.totalCopies,
        uniqueOwners: overview.uniqueOwners,
        collectionsPerPrivacy: overview.collectionsPerPrivacy,
        collectionsPerMediaType: overview.collectionsPerMediaType,
        createdThisMonth: {
            count: overview.createdThisMonth,
            comparedToLastMonth: overview.createdThisMonth - overview.createdPreviousMonth,
        },
        dynamicLists: {
            ...dynamicLists,
            comparedToLastMonth: dynamicLists.createdThisMonth - dynamicLists.createdPreviousMonth,
        },
    };
};


export const getPaginatedLists = (data: AdminListsSearch) => {
    return data.listType === "dynamic"
        ? getPaginatedDynamicLists(data)
        : getPaginatedCollections(data);
};
