import {and, desc, eq, sql} from "drizzle-orm";
import {capitalize} from "@/lib/utils/formatting/text";
import {MediaType, PrivacyType} from "@/lib/utils/enums";
import {getDbClient} from "@/lib/server/database/async-storage";
import type {SharedLinkTarget, SharedLinkTargetKind} from "@/lib/schemas/shared-links.schema";
import {collections, dynamicLists, sharedLinks, user, userMediaSettings} from "@/lib/server/database/schema";


export interface OwnSharedLink {
    id: number;
    token: string;
    title: string;
    createdAt: string;
    isTargetActive: boolean;
    mediaType: MediaType | null;
    collectionId: number | null;
    dynamicListId: number | null;
    targetKind: SharedLinkTargetKind;
    collectionPrivacy: PrivacyType | null;
}


export interface SharedLinkRecord {
    id: number;
    token: string;
    createdAt: string;
    mediaType: MediaType | null;
    collectionId: number | null;
    dynamicListId: number | null;
    targetKind: SharedLinkTargetKind;
}


const targetCondition = (userId: number, target: SharedLinkTarget) => {
    if (target.targetKind === "tracking") {
        return and(
            eq(sharedLinks.userId, userId),
            eq(sharedLinks.targetKind, "tracking"),
            eq(sharedLinks.mediaType, target.mediaType),
        );
    }

    if (target.targetKind === "dynamic") {
        return and(
            eq(sharedLinks.userId, userId),
            eq(sharedLinks.targetKind, "dynamic"),
            eq(sharedLinks.dynamicListId, target.dynamicListId),
        );
    }

    return and(
        eq(sharedLinks.userId, userId),
        eq(sharedLinks.targetKind, "collection"),
        eq(sharedLinks.collectionId, target.collectionId),
    );
};


const linkSelection = {
    id: sharedLinks.id,
    token: sharedLinks.token,
    createdAt: sharedLinks.createdAt,
    mediaType: sharedLinks.mediaType,
    targetKind: sharedLinks.targetKind,
    collectionId: sharedLinks.collectionId,
    dynamicListId: sharedLinks.dynamicListId,
};


export class SharedLinksRepository {
    static getOwn(userId: number): OwnSharedLink[] {
        const rows = getDbClient()
            .select({
                ...linkSelection,
                dynamicSpec: dynamicLists.spec,
                collectionTitle: collections.title,
                collectionPrivacy: collections.privacy,
                mediaTypeActive: userMediaSettings.active,
            }).from(sharedLinks)
            .leftJoin(dynamicLists, eq(dynamicLists.id, sharedLinks.dynamicListId))
            .leftJoin(collections, eq(collections.id, sharedLinks.collectionId))
            .leftJoin(userMediaSettings, and(
                eq(userMediaSettings.userId, sharedLinks.userId),
                eq(userMediaSettings.mediaType, sharedLinks.mediaType),
            )).where(eq(sharedLinks.userId, userId))
            .orderBy(desc(sharedLinks.createdAt), desc(sharedLinks.id))
            .all();

        return rows.map((row) => {
            if (row.targetKind === "tracking") {
                return {
                    id: row.id,
                    token: row.token,
                    collectionId: null,
                    dynamicListId: null,
                    collectionPrivacy: null,
                    createdAt: row.createdAt,
                    mediaType: row.mediaType,
                    targetKind: row.targetKind,
                    title: capitalize(row.mediaType!),
                    isTargetActive: row.mediaTypeActive ?? (row.mediaType === MediaType.SERIES || row.mediaType === MediaType.MOVIES),
                };
            }

            if (row.targetKind === "dynamic") {
                return {
                    id: row.id,
                    mediaType: null,
                    token: row.token,
                    collectionId: null,
                    isTargetActive: true,
                    collectionPrivacy: null,
                    createdAt: row.createdAt,
                    targetKind: row.targetKind,
                    title: row.dynamicSpec!.title,
                    dynamicListId: row.dynamicListId,
                };
            }

            return {
                id: row.id,
                mediaType: null,
                token: row.token,
                dynamicListId: null,
                isTargetActive: true,
                createdAt: row.createdAt,
                targetKind: row.targetKind,
                title: row.collectionTitle!,
                collectionId: row.collectionId,
                collectionPrivacy: row.collectionPrivacy,
            };
        });
    }

    static findByToken(token: string) {
        return getDbClient()
            .select({
                ...linkSelection,
                ownerName: user.name,
                userId: sharedLinks.userId,
            }).from(sharedLinks)
            .innerJoin(user, eq(user.id, sharedLinks.userId))
            .where(eq(sharedLinks.token, token))
            .get();
    }

    static findByTarget(userId: number, target: SharedLinkTarget): SharedLinkRecord | undefined {
        return getDbClient()
            .select(linkSelection)
            .from(sharedLinks)
            .where(targetCondition(userId, target))
            .get();
    }

    static create(userId: number, target: SharedLinkTarget, token: string): SharedLinkRecord {
        return getDbClient()
            .insert(sharedLinks)
            .values({
                userId,
                token,
                targetKind: target.targetKind,
                mediaType: target.targetKind === "tracking" ? target.mediaType : null,
                dynamicListId: target.targetKind === "dynamic" ? target.dynamicListId : null,
                collectionId: target.targetKind === "collection" ? target.collectionId : null,
            }).returning(linkSelection)
            .get();
    }

    static regenerateById(userId: number, id: number, token: string): SharedLinkRecord | undefined {
        return getDbClient()
            .update(sharedLinks)
            .set({
                token,
                createdAt: sql`(CURRENT_TIMESTAMP)`,
            }).where(and(eq(sharedLinks.id, id), eq(sharedLinks.userId, userId)))
            .returning(linkSelection)
            .get();
    }

    static deleteById(userId: number, id: number) {
        return getDbClient()
            .delete(sharedLinks)
            .where(and(eq(sharedLinks.id, id), eq(sharedLinks.userId, userId)))
            .returning({ id: sharedLinks.id })
            .get();
    }

    static deleteAll(userId: number) {
        getDbClient()
            .delete(sharedLinks)
            .where(eq(sharedLinks.userId, userId))
            .run();
    }

    static getOwnerMediaSettings(userId: number) {
        return getDbClient()
            .select({
                active: userMediaSettings.active,
                mediaType: userMediaSettings.mediaType,
                timeSpent: userMediaSettings.timeSpent,
            }).from(userMediaSettings)
            .where(eq(userMediaSettings.userId, userId))
            .all();
    }
}
