import {and, asc, desc, eq, like, or, sql} from "drizzle-orm";
import {getImageUrl} from "@/lib/server/core/images/image-url";
import {getDbClient} from "@/lib/server/database/async-storage";
import {MediaType, SocialState, Status} from "@/lib/utils/enums";
import {getServerMediaDefinition} from "@/lib/media-definitions/definition.registry.server";
import {collectionItems, collections, dynamicLists, followers, user} from "@/lib/server/database/schema";


const MAX_MEDIA_RESULTS = 8;
const MAX_SEARCH_TOKENS = 6;
const MAX_SECONDARY_RESULTS = 5;


const likePattern = (query: string) => `%${escapeLike(query)}%`;

const prefixPattern = (query: string) => `${escapeLike(query)}%`;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const toSearchTokens = (query: string) => query.split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_TOKENS);


const matchAllTokens = (expression: ReturnType<typeof sql> | typeof collections.title | typeof user.name, tokens: string[]) => {
    return and(...tokens.map(token => sql`${expression} LIKE ${likePattern(token)} ESCAPE '\\'`));
};


export const searchCommandPalette = async (userId: number, activeMediaTypes: MediaType[], rawQuery: string) => {
    const db = getDbClient();
    const query = rawQuery.trim();

    const prefix = prefixPattern(query);
    const tokens = toSearchTokens(query);
    const media = searchTrackedMedia(userId, activeMediaTypes, tokens, prefix);

    const userCollections = db
        .select({
            id: collections.id,
            title: collections.title,
            itemsCount: sql<number>`(
                SELECT COUNT(*)
                FROM ${collectionItems}
                WHERE ${collectionItems.collectionId} = ${collections.id}
            )`,
        }).from(collections)
        .where(and(
            eq(collections.ownerId, userId),
            matchAllTokens(collections.title, tokens),
        )).orderBy(
            sql`CASE WHEN ${collections.title} LIKE ${prefix} ESCAPE '\\' THEN 0 ELSE 1 END`,
            desc(collections.updatedAt),
            asc(sql`${collections.title} COLLATE NOCASE`),
        ).limit(MAX_SECONDARY_RESULTS)
        .all();

    const dynamicTitle = sql<string>`json_extract(${dynamicLists.spec}, '$.title')`;
    const userDynamicLists = db
        .select({
            id: dynamicLists.id,
            title: dynamicTitle,
        }).from(dynamicLists)
        .where(and(
            eq(dynamicLists.userId, userId),
            matchAllTokens(dynamicTitle, tokens),
        )).orderBy(
            sql`CASE WHEN ${dynamicTitle} LIKE ${prefix} ESCAPE '\\' THEN 0 ELSE 1 END`,
            desc(dynamicLists.updatedAt),
            asc(sql`${dynamicTitle} COLLATE NOCASE`),
        ).limit(MAX_SECONDARY_RESULTS)
        .all();

    const userFollows = db
        .select({
            id: user.id,
            name: user.name,
            image: user.image,
        }).from(followers)
        .innerJoin(user, eq(followers.followedId, user.id))
        .where(and(
            eq(followers.followerId, userId),
            eq(followers.status, SocialState.ACCEPTED),
            matchAllTokens(user.name, tokens),
        )).orderBy(
            sql`CASE WHEN ${user.name} LIKE ${prefix} ESCAPE '\\' THEN 0 ELSE 1 END`,
            asc(sql`${user.name} COLLATE NOCASE`),
        ).limit(MAX_SECONDARY_RESULTS)
        .all();

    return {
        media,
        follows: userFollows,
        collections: userCollections,
        dynamicLists: userDynamicLists,
    };
};


const searchTrackedMedia = (userId: number, activeMediaTypes: MediaType[], tokens: string[], prefix: string) => {
    if (activeMediaTypes.length === 0) return [];

    const db = getDbClient();

    const queries = activeMediaTypes.map(mediaType => {
        const { repository: { tables: { mediaTable, listTable } } } = getServerMediaDefinition(mediaType);

        const displayName = listTable.customTitle ?? mediaTable.name;
        const tokenConditions = tokens.map(token => {
            const pattern = likePattern(token);
            const fields = [like(mediaTable.name, pattern).append(sql` ESCAPE '\\'`)];

            if (listTable.customTitle) {
                fields.push(like(listTable.customTitle, pattern).append(sql` ESCAPE '\\'`));
            }

            if (mediaTable.originalName) {
                fields.push(like(mediaTable.originalName, pattern).append(sql` ESCAPE '\\'`));
            }

            return or(...fields);
        });

        const rank = sql<number>`CASE WHEN ${displayName} LIKE ${prefix} ESCAPE '\\' THEN 0 ELSE 1 END`;

        return db
            .select({
                rank: rank.as("rank"),
                name: displayName.as("name"),
                rating: listTable.rating.as("rating"),
                status: listTable.status.as("status"),
                mediaId: listTable.mediaId.as("media_id"),
                favorite: listTable.favorite.as("favorite"),
                mediaType: sql<MediaType>`${mediaType}`.as("media_type"),
                imageCover: sql<string>`COALESCE(${listTable.customCover}, ${mediaTable.imageCover})`.as("image_cover"),
                updatedAt: sql<number>`JULIANDAY(COALESCE(${listTable.lastUpdated}, ${listTable.addedAt}))`.as("updated_at"),
            }).from(listTable)
            .innerJoin(mediaTable, eq(listTable.mediaId, mediaTable.id))
            .where(and(
                eq(listTable.userId, userId),
                ...tokenConditions,
            )).$dynamic();
    });

    const [firstQuery, ...otherQueries] = queries;
    for (const next of otherQueries) {
        firstQuery.unionAll(next);
    }
    
    const combined = firstQuery.as("command_palette_media");

    const rows = db
        .select()
        .from(combined)
        .orderBy(
            asc(combined.rank),
            desc(combined.updatedAt),
            asc(sql`${combined.name} COLLATE NOCASE`),
            asc(combined.mediaType),
            asc(combined.mediaId),
        ).limit(MAX_MEDIA_RESULTS)
        .all();

    return rows.map(({ rank: _rank, updatedAt: _updatedAt, imageCover, favorite, ...row }) => ({
        ...row,
        favorite: Boolean(favorite),
        status: row.status as Status,
        imageCover: getImageUrl(getServerMediaDefinition(row.mediaType).identity.coverDirectory, imageCover),
    }));
};
