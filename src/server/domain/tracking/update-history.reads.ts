import {alias} from "drizzle-orm/sqlite-core";
import {paginate} from "@/server/database/pagination";
import {getDbClient} from "@/server/database/async-storage";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import {MediaType, SocialState, UpdateType} from "@/shared/utils/enums";
import {Actor, followFeedProfileVisibilityCondition} from "@/server/authorization";
import {followers, user, userMediaSettings, userMediaUpdate} from "@/server/database/schema";
import {and, count, desc, eq, getTableColumns, gt, gte, inArray, isNull, like, SQL, sql} from "drizzle-orm";


const BULK_IMPORT_GRACE_MONTHS = 2;
const BULK_IMPORT_UPDATE_THRESHOLD = 200;

const activeMediaSettingsJoin = and(
    eq(userMediaSettings.userId, userMediaUpdate.userId),
    eq(userMediaSettings.mediaType, userMediaUpdate.mediaType),
    eq(userMediaSettings.active, true),
);

const selectLikelyBulkImportUserMonths = () => {
    const bulkUpdate = alias(userMediaUpdate, "bulk_update");

    return getDbClient()
        .select({
            userId: bulkUpdate.userId,
            monthBucket: sql<string>`strftime('%Y-%m', ${bulkUpdate.timestamp})`.as("month_bucket"),
        })
        .from(bulkUpdate)
        .innerJoin(user, eq(user.id, bulkUpdate.userId))
        .where(and(
            gte(bulkUpdate.timestamp, sql<string>`date(${user.createdAt}, 'start of month')`),
            sql`${bulkUpdate.timestamp} < date(${user.createdAt}, 'start of month', '+' || ${BULK_IMPORT_GRACE_MONTHS} || ' months')`,
        ))
        .groupBy(bulkUpdate.userId, sql`strftime('%Y-%m', ${bulkUpdate.timestamp})`)
        .having(gt(count(), BULK_IMPORT_UPDATE_THRESHOLD))
        .as("likely_bulk_update_months");
};


export const getUserUpdates = (userId: number, limit = 6) => {
    return getDbClient()
        .select({ ...getTableColumns(userMediaUpdate) })
        .from(userMediaUpdate)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(eq(userMediaUpdate.userId, userId))
        .orderBy(desc(userMediaUpdate.timestamp), desc(userMediaUpdate.id))
        .limit(limit)
        .all();
};


export const getUserUpdatesPaginated = (filters: SimpleSearch, userId?: number) => {
    const search = filters.search ?? "";

    const baseConditions: SQL[] = [];
    if (userId !== undefined) {
        baseConditions.push(
            eq(userMediaUpdate.userId, userId),
            inArray(
                userMediaUpdate.mediaType,
                getDbClient()
                    .select({ mediaType: userMediaSettings.mediaType })
                    .from(userMediaSettings)
                    .where(and(eq(userMediaSettings.userId, userId), eq(userMediaSettings.active, true))),
            ),
        );
    }
    if (search) baseConditions.push(like(userMediaUpdate.mediaName, `%${search}%`));

    const queryItems = getDbClient()
        .select({
            ...(userId === undefined ? { username: user.name } : {}),
            ...getTableColumns(userMediaUpdate),
        })
        .from(userMediaUpdate);

    if (userId === undefined) {
        queryItems.innerJoin(user, eq(userMediaUpdate.userId, user.id));
    }

    const { items, total } = paginate({
        page: filters.page,
        perPage: filters.perPage,
        getTotal: () => {
            return getDbClient()
                .select({ count: sql<number>`count()` })
                .from(userMediaUpdate)
                .where(baseConditions.length > 0 ? and(...baseConditions) : undefined)
                .get()?.count ?? 0;
        },
        getItems: ({ limit, offset }) => {
            return queryItems
                .where(baseConditions.length > 0 ? and(...baseConditions) : undefined)
                .orderBy(desc(userMediaUpdate.timestamp), desc(userMediaUpdate.id))
                .offset(offset)
                .limit(limit)
                .all();
        },
    });

    return { total, items };
};


export const getUserMediaHistory = (userId: number, mediaType: MediaType, mediaId: number) => {
    return getDbClient()
        .select()
        .from(userMediaUpdate)
        .where(and(
            eq(userMediaUpdate.userId, userId),
            eq(userMediaUpdate.mediaType, mediaType),
            eq(userMediaUpdate.mediaId, mediaId),
        ))
        .orderBy(desc(userMediaUpdate.timestamp), desc(userMediaUpdate.id))
        .all();
};


export const getFollowsUpdates = (profileOwnerId: number, actor: Actor, limit = 10) => {
    const followedByB = getDbClient()
        .select({ id: followers.followedId })
        .from(followers)
        .where(and(eq(followers.followerId, profileOwnerId), eq(followers.status, SocialState.ACCEPTED)));

    return getDbClient()
        .select({
            username: user.name,
            ...getTableColumns(userMediaUpdate),
        })
        .from(userMediaUpdate)
        .innerJoin(user, eq(userMediaUpdate.userId, user.id))
        .innerJoin(userMediaSettings, activeMediaSettingsJoin)
        .where(and(
            inArray(userMediaUpdate.userId, followedByB),
            followFeedProfileVisibilityCondition(actor),
        ))
        .orderBy(desc(userMediaUpdate.timestamp), desc(userMediaUpdate.id))
        .limit(limit)
        .all();
};


export const getMediaUpdateFingerprint = ({ mediaType, userId, excludeBulkImports }: { userId?: number; mediaType?: MediaType; excludeBulkImports?: boolean }) => {
    const conditions: SQL[] = [];
    if (userId) conditions.push(eq(userMediaUpdate.userId, userId));
    if (mediaType) conditions.push(eq(userMediaUpdate.mediaType, mediaType));

    const likelyBulkMonths = excludeBulkImports ? selectLikelyBulkImportUserMonths() : null;
    if (likelyBulkMonths) conditions.push(isNull(likelyBulkMonths.userId));

    const updatesQuery = getDbClient()
        .select({
            mediaId: userMediaUpdate.mediaId,
            timestamp: userMediaUpdate.timestamp,
            mediaName: userMediaUpdate.mediaName,
            mediaType: userMediaUpdate.mediaType,
            updateType: userMediaUpdate.updateType,
        })
        .from(userMediaUpdate)
        .innerJoin(userMediaSettings, activeMediaSettingsJoin).$dynamic();

    if (likelyBulkMonths) {
        updatesQuery.leftJoin(likelyBulkMonths, and(
            eq(userMediaUpdate.userId, likelyBulkMonths.userId),
            eq(sql<string>`strftime('%Y-%m', ${userMediaUpdate.timestamp})`, likelyBulkMonths.monthBucket),
        ));
    }

    const [result] = getDbClient().all<{
        activeDays: number;
        updateTypes: string;
        mostTouched: string | null;
        firstUpdateAt: string | null;
    }>(sql`
        WITH fingerprint_updates AS MATERIALIZED (
            ${updatesQuery.where(and(...conditions)).getSQL()}
        )
        SELECT
            MIN(timestamp) AS firstUpdateAt,
            COUNT(DISTINCT date(timestamp)) AS activeDays,
            (
                SELECT json_group_array(json_object('value', value, 'updateType', update_type))
                FROM (
                    SELECT update_type, COUNT(*) AS value
                    FROM fingerprint_updates
                    GROUP BY update_type
                    ORDER BY value DESC
                )
            ) AS updateTypes,
            (
                SELECT json_object('updates', COUNT(*), 'mediaId', media_id, 'mediaName', media_name, 'mediaType', media_type)
                FROM fingerprint_updates
                GROUP BY media_type, media_id, media_name
                ORDER BY COUNT(*) DESC
                LIMIT 1
            ) AS mostTouched
        FROM fingerprint_updates
    `);

    return {
        activeDays: result.activeDays,
        firstUpdateAt: result.firstUpdateAt,
        updateTypes: JSON.parse(result.updateTypes) as { value: number; updateType: UpdateType }[],
        mostTouched: result.mostTouched === null ? null : JSON.parse(result.mostTouched) as {
            updates: number;
            mediaId: number;
            mediaName: string;
            mediaType: MediaType;
        },
    };
};
