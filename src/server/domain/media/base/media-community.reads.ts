import type {InferSelectModel} from "drizzle-orm";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import {SocialState} from "@/shared/utils/enums";
import {getDbClient} from "@/server/database/async-storage";
import {resolvePagination} from "@/server/database/pagination";
import {followers, user, userMediaSettings} from "@/server/database/schema";
import {and, asc, count, desc, eq, getTableColumns, like, sql} from "drizzle-orm";
import {type Actor, profileVisibilityCondition} from "@/server/authorization";
import type {AnyServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import type {MediaCommunityActivityStats, UserFollowsMediaData} from "@/shared/types/user-media.types";


export const createMediaCommunityReads = <TDef extends AnyServerMediaDefinition>(definition: TDef) => {
    const { mediaType } = definition.identity;
    const { listTable } = definition.persistence.tables;

    return {
        getMediaCommunityActivity(actor: Actor, mediaId: number, search: SimpleSearch) {
            const totalRedo = listTable.redo ? sql<number>`COALESCE(SUM(${listTable.redo}), 0)` : sql<number>`0`;
            const totalPlaytime = listTable.playtime ? sql<number>`COALESCE(SUM(${listTable.playtime}), 0)` : sql<number>`0`;

            const { page, perPage, offset, limit } = resolvePagination({
                maxPerPage: 50,
                page: search.page,
                defaultPerPage: 8,
                perPage: search.perPage,
            });

            const conditions = and(
                eq(listTable.mediaId, mediaId),
                profileVisibilityCondition(actor),
                search.search ? like(user.name, `%${search.search}%`) : undefined,
            );

            const stats = getDbClient()
                .select({
                    totalRedo,
                    totalPlaytime,
                    total: count(listTable.id),
                    averageRating: sql<number | null>`AVG(${listTable.rating})`,
                    likedCount: sql<number>`COALESCE(SUM(CASE WHEN ${listTable.favorite} = 1 THEN 1 ELSE 0 END), 0)`,
                })
                .from(listTable)
                .innerJoin(user, eq(user.id, listTable.userId))
                .innerJoin(userMediaSettings, and(
                    eq(userMediaSettings.userId, listTable.userId),
                    eq(userMediaSettings.mediaType, mediaType),
                    eq(userMediaSettings.active, true),
                ))
                .where(conditions)
                .get();

            const items = getDbClient()
                .select({
                    id: user.id,
                    name: user.name,
                    image: user.image,
                    userMedia: {
                        ...getTableColumns(listTable),
                        comment: sql<string | null>`NULL`,
                    },
                    ratingSystem: user.ratingSystem,
                })
                .from(listTable)
                .innerJoin(user, eq(user.id, listTable.userId))
                .innerJoin(userMediaSettings, and(
                    eq(userMediaSettings.active, true),
                    eq(userMediaSettings.userId, listTable.userId),
                    eq(userMediaSettings.mediaType, mediaType),
                ))
                .where(conditions)
                .orderBy(desc(sql`COALESCE(${listTable.lastUpdated}, ${listTable.addedAt})`))
                .limit(limit)
                .offset(offset)
                .all();

            const total = stats?.total ?? 0;

            return {
                page,
                items: items as UserFollowsMediaData<InferSelectModel<TDef["persistence"]["tables"]["listTable"]>>[],
                total,
                perPage,
                pages: Math.ceil(total / perPage),
                stats: {
                    total,
                    totalRedo: stats?.totalRedo ?? 0,
                    likedCount: stats?.likedCount ?? 0,
                    totalPlaytime: stats?.totalPlaytime ?? 0,
                    averageRating: stats?.averageRating ?? null,
                } satisfies MediaCommunityActivityStats,
            };
        },

        getUserFollowsMediaData(userId: number | undefined, mediaId: number): UserFollowsMediaData<InferSelectModel<TDef["persistence"]["tables"]["listTable"]>>[] {
            if (!userId) return [];

            const inFollowsLists = getDbClient()
                .select({
                    id: user.id,
                    name: user.name,
                    image: user.image,
                    userMedia: listTable,
                    ratingSystem: user.ratingSystem,
                })
                .from(followers)
                .innerJoin(user, eq(user.id, followers.followedId))
                .innerJoin(listTable, eq(listTable.userId, followers.followedId))
                .innerJoin(userMediaSettings, and(
                    eq(userMediaSettings.userId, listTable.userId),
                    eq(userMediaSettings.mediaType, mediaType),
                    eq(userMediaSettings.active, true),
                ))
                .where(and(eq(followers.followerId, userId), eq(followers.status, SocialState.ACCEPTED), eq(listTable.mediaId, mediaId)))
                .orderBy(asc(user.name))
                .all();

            return inFollowsLists as UserFollowsMediaData<InferSelectModel<TDef["persistence"]["tables"]["listTable"]>>[];
        },
    };
};
