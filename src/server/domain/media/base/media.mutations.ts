import {and, eq, type InferInsertModel, type InferSelectModel, sql, type SQL} from "drizzle-orm";
import type {SQLiteColumn, SQLiteInsertValue, SQLiteTable, SQLiteUpdateSetSource} from "drizzle-orm/sqlite-core";
import {mediaTags} from "@/server/database/schema";
import {DeltaStats} from "@/shared/types/stats.types";
import {Status, TagAction, UpdateType} from "@/shared/utils/enums";
import type {Tag} from "@/shared/types/media-common.types";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {MediaCoverUpdate} from "@/shared/schemas/common.schema";
import type {UpdateUserMedia} from "@/shared/schemas/user-media.schema";
import {getDbClient, withTransaction} from "@/server/database/async-storage";
import {saveImageFromUrl, saveUploadedImage} from "@/server/core/images/image-saver";
import type {MediaReads} from "@/server/domain/media/base/media.reads";
import {AnyServerMediaDefinition} from "@/server/domain/media/base/media.definition";
import * as dynamicListMutations from "@/server/domain/dynamic-lists/dynamic-lists.mutations";
import {UpdateHandlerFn, UpdateUserMediaDetails, UserMediaWithTags} from "@/shared/types/user-media.types";
import {createMediaEditPayloadSchema, type EditMediaDetailsPayloadByType} from "@/shared/schemas/media-details.schema";


const USER_MEDIA_INSERT_BATCH_SIZE = 200;


type MediaRelationTable = SQLiteTable & { mediaId: SQLiteColumn };


export const insertMediaRelations = <TTable extends MediaRelationTable>(
    tx: ReturnType<typeof getDbClient>,
    table: TTable,
    mediaId: number,
    rows: readonly Omit<InferInsertModel<TTable>, "id" | "mediaId">[] | null | undefined,
) => {
    if (!rows?.length) return;
    tx.insert(table)
        .values(rows.map((row) => ({ mediaId, ...row })) as SQLiteInsertValue<TTable>[])
        .onConflictDoNothing()
        .run();
};


export const replaceMediaRelations = <TTable extends MediaRelationTable>(
    tx: ReturnType<typeof getDbClient>,
    table: TTable,
    mediaId: number,
    rows: readonly Omit<InferInsertModel<TTable>, "id" | "mediaId">[] | null | undefined,
) => {
    if (!Array.isArray(rows)) return;
    tx.delete(table).where(eq(table.mediaId, mediaId)).run();
    insertMediaRelations(tx, table, mediaId, rows);
};


export const upsertMediaRecord = <TMediaTable extends AnyServerMediaDefinition["persistence"]["tables"]["mediaTable"]>(
    tx: ReturnType<typeof getDbClient>,
    mediaTable: TMediaTable,
    mediaData: Record<string, any>,
    lastApiUpdate: SQL | null = sql`datetime('now')`,
) => {
    const [media] = tx
        .insert(mediaTable)
        .values({
            ...mediaData,
            lastApiUpdate,
        } as SQLiteInsertValue<TMediaTable>)
        .onConflictDoUpdate({
            target: mediaTable.apiId,
            set: { lastApiUpdate } as SQLiteUpdateSetSource<TMediaTable>,
        })
        .returning({ id: mediaTable.id })
        .all();

    return media.id as number;
};


export const updateMediaRecord = <TMediaTable extends AnyServerMediaDefinition["persistence"]["tables"]["mediaTable"]>(
    tx: ReturnType<typeof getDbClient>,
    mediaTable: TMediaTable,
    mediaData: Record<string, any> & { apiId: string | number; imageCover?: string },
    lastApiUpdate: SQL | null = sql`datetime('now')`,
) => {
    return tx
        .update(mediaTable)
        .set({
            ...mediaData,
            lastApiUpdate,
            imageCover: mediaData.imageCover === "default.jpg" ? undefined : mediaData.imageCover,
        } as SQLiteUpdateSetSource<TMediaTable>)
        .where(eq(mediaTable.apiId, mediaData.apiId))
        .returning()
        .get() as InferSelectModel<TMediaTable> | undefined;
};


export function createSimpleUpdateHandler<K extends string>(propName: K): UpdateHandlerFn<any, any, any> {
    return (currentState, payload) => {
        const newState = { ...currentState, [propName]: payload[propName] };
        return [newState, null];
    };
}


type MediaUpdateHandlers<TDef extends AnyServerMediaDefinition> = Partial<Record<
    UpdateType,
    UpdateHandlerFn<InferSelectModel<TDef["persistence"]["tables"]["listTable"]>, any, InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>>
>>;


type CreateMediaMutationsConfig<TDef extends AnyServerMediaDefinition, TUpdateDetails> = {
    handlers: MediaUpdateHandlers<TDef>;
    insertUserMedia: (
        userId: number,
        media: InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>,
        status: Status,
    ) => InferSelectModel<TDef["persistence"]["tables"]["listTable"]>;
    updateMediaWithDetails: (details: TUpdateDetails) => boolean;
    persistUserMediaUpdate?: (
        userId: number,
        mediaId: number,
        updateData: any,
        updateRow: (userId: number, mediaId: number, data: any) => InferSelectModel<TDef["persistence"]["tables"]["listTable"]>,
    ) => InferSelectModel<TDef["persistence"]["tables"]["listTable"]>;
    buildEditableUpdate?: (
        payload: EditMediaDetailsPayloadByType[TDef["identity"]["mediaType"]],
        media: InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>,
        resolvedCover?: string,
    ) => TUpdateDetails;
};


export function createMediaMutations<TDef extends AnyServerMediaDefinition, TUpdateDetails = any>(
    definition: TDef,
    reads: Pick<MediaReads<TDef>, "findById" | "findUserMedia">,
    config: CreateMediaMutationsConfig<TDef, TUpdateDetails>,
) {
    const baseDefinition: AnyServerMediaDefinition = definition;
    const { identity, persistence, policy } = baseDefinition;

    type TListTableInsert = InferInsertModel<TDef["persistence"]["tables"]["listTable"]>;
    type TListTableSelect = InferSelectModel<TDef["persistence"]["tables"]["listTable"]>;
    type TMediaTableSelect = InferSelectModel<TDef["persistence"]["tables"]["mediaTable"]>;

    const editPayloadSchema = createMediaEditPayloadSchema(identity.mediaType, policy.editableFields);

    const updateHandlers: MediaUpdateHandlers<TDef> = {
        [UpdateType.RATING]: createSimpleUpdateHandler("rating"),
        [UpdateType.COMMENT]: createSimpleUpdateHandler("comment"),
        [UpdateType.FAVORITE]: createSimpleUpdateHandler("favorite"),
        ...config.handlers,
    };

    function calculateDeltaStats(
        oldState: UserMediaWithTags<TListTableSelect> | null,
        newState: TListTableSelect | null,
        media: TMediaTableSelect,
    ): DeltaStats {
        const { progressTotals } = policy;

        const oldTotals = progressTotals(oldState, media);
        const newTotals = progressTotals(newState, media);

        const delta: DeltaStats = {
            entriesRated: 0,
            sumEntriesRated: 0,
            entriesCommented: 0,
            entriesFavorites: 0,
            timeSpent: newTotals.timeSpent - oldTotals.timeSpent,
            totalRedo: newTotals.totalRedo - oldTotals.totalRedo,
            totalSpecific: newTotals.totalSpecific - oldTotals.totalSpecific,
        };

        if (!oldState && newState) delta.totalEntries = 1;
        else if (oldState && !newState) delta.totalEntries = -1;

        if (oldState?.status !== newState?.status) {
            const statusCounts: Partial<Record<Status, number>> = {};

            if (oldState) statusCounts[oldState.status as Status] = -1;
            if (newState) statusCounts[newState.status as Status] = (statusCounts[newState.status as Status] ?? 0) + 1;

            delta.statusCounts = statusCounts;
        }

        const oldRating = oldState?.rating;
        const newRating = newState?.rating;

        const isRated = newRating != null;
        const wasRated = oldRating != null;

        if (wasRated && !isRated) {
            delta.entriesRated = -1;
            delta.sumEntriesRated = -oldRating;
        }
        else if (!wasRated && isRated) {
            delta.entriesRated = 1;
            delta.sumEntriesRated = newRating;
        }
        else if (wasRated && isRated && oldRating !== newRating) {
            delta.sumEntriesRated = newRating - oldRating;
        }

        const wasCommented = !!oldState?.comment;
        const isCommented = !!newState?.comment;
        if (wasCommented !== isCommented) delta.entriesCommented = isCommented ? 1 : -1;

        const wasFavorited = !!oldState?.favorite;
        const isFavorited = !!newState?.favorite;
        if (wasFavorited !== isFavorited) delta.entriesFavorites = isFavorited ? 1 : -1;

        return delta;
    }

    function updateUserMediaRow(
        userId: number,
        mediaId: number,
        updateData: Partial<TListTableSelect> | { releaseNotificationsEnabled: boolean } | { customCover: string | null },
    ): TListTableSelect {
        const { listTable } = persistence.tables;

        const [result] = getDbClient()
            .update(listTable)
            .set({
                ...updateData,
                lastUpdated: sql`datetime('now')`,
            })
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .returning()
            .all();

        return result as TListTableSelect;
    }

    function lockByApiId(apiId: number | string) {
        const { mediaTable } = persistence.tables;

        getDbClient()
            .update(mediaTable)
            .set({ lockStatus: true })
            .where(eq(mediaTable.apiId, apiId))
            .run();
    }

    function bulkInsertUserMedia(rows: TListTableInsert[]) {
        const { listTable } = persistence.tables;

        if (rows.length === 0) return [];

        return withTransaction(() => {
            const insertedRows: TListTableSelect[] = [];

            for (let offset = 0; offset < rows.length; offset += USER_MEDIA_INSERT_BATCH_SIZE) {
                const batch = rows.slice(offset, offset + USER_MEDIA_INSERT_BATCH_SIZE);
                const inserted = getDbClient()
                    .insert(listTable)
                    .values(batch)
                    .onConflictDoNothing({ target: [listTable.userId, listTable.mediaId] })
                    .returning()
                    .all();

                insertedRows.push(...inserted as TListTableSelect[]);
            }

            return insertedRows;
        });
    }

    function addMediaToUserList(userId: number, mediaId: number, status: Status = Status.PLANNED) {
        const media = reads.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const oldState = reads.findUserMedia(userId, mediaId);
        if (oldState) throw rpcErrors.BAD_REQUEST({ message: "Media already in your list" });

        const newState = config.insertUserMedia(userId, media, status);
        const delta = calculateDeltaStats(null, newState, media);

        return {
            media,
            delta,
            newState,
            logPayload: { oldValue: null, newValue: newState.status },
        };
    }

    function updateUserMediaDetails(
        userId: number,
        mediaId: number,
        payload: UpdateUserMedia["payload"],
    ): UpdateUserMediaDetails<TMediaTableSelect, TListTableSelect> {
        const media = reads.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const oldState = reads.findUserMedia(userId, mediaId);
        if (!oldState) throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });

        const updateHandler = updateHandlers[payload.type];
        if (!updateHandler) throw new Error(`No handler found for command type: ${payload.type}`);
        const [completeNewData, logPayload] = updateHandler(oldState, payload, media);

        const newState = config.persistUserMediaUpdate
            ? config.persistUserMediaUpdate(userId, mediaId, completeNewData, updateUserMediaRow)
            : updateUserMediaRow(userId, mediaId, completeNewData);
        const delta = calculateDeltaStats(oldState, newState, media);

        const statusLogPayload = payload.type !== UpdateType.STATUS && oldState.status !== newState.status
            ? { oldValue: oldState.status, newValue: newState.status }
            : null;

        return { media, delta, newState, logPayload, statusLogPayload };
    }

    function updateUserMediaNotifications(userId: number, mediaId: number, releaseNotificationsEnabled: boolean) {
        if (!reads.findUserMedia(userId, mediaId)) {
            throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });
        }

        return updateUserMediaRow(userId, mediaId, { releaseNotificationsEnabled });
    }

    async function updateUserCustomCover(userId: number, payload: MediaCoverUpdate) {
        const media = reads.findById(payload.mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const userMedia = reads.findUserMedia(userId, payload.mediaId);
        if (!userMedia) throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });

        let imageName: string | null = null;
        if (!payload.remove) {
            const dirSaveName = identity.coverDirectory;

            if (payload.imageFile) {
                imageName = await saveUploadedImage({ dirSaveName, file: payload.imageFile });
            }
            else if (payload.imageUrl) {
                imageName = await saveImageFromUrl({ dirSaveName, imageUrl: payload.imageUrl });
            }

            if (!imageName || imageName === "default.jpg") {
                throw rpcErrors.BAD_REQUEST({ message: "Could not update the custom cover. Please choose another one." });
            }
        }

        return updateUserMediaRow(userId, payload.mediaId, { customCover: imageName });
    }

    function removeMediaFromUserList(userId: number, mediaId: number) {
        const media = reads.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const oldState = reads.findUserMedia(userId, mediaId);
        if (!oldState) throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });

        const { listTable } = persistence.tables;
        getDbClient()
            .delete(listTable)
            .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
            .run();

        return calculateDeltaStats(oldState, null, media);
    }

    function editUserTag(userId: number, tag: Tag, action: TagAction, mediaId?: number) {
        const { mediaType } = identity;
        const { listTable, tagTable } = persistence.tables;

        return withTransaction(() => {
            const db = getDbClient();
            const owner = and(eq(mediaTags.userId, userId), eq(mediaTags.mediaType, mediaType));

            const listEntry = mediaId === undefined
                ? undefined
                : db.select({ id: listTable.id })
                    .from(listTable)
                    .where(and(eq(listTable.userId, userId), eq(listTable.mediaId, mediaId)))
                    .get();

            if (mediaId !== undefined && !listEntry) {
                throw rpcErrors.BAD_REQUEST({ message: "Media not in your list" });
            }

            if (action === TagAction.ADD) {
                let tagIdentity = db
                    .select()
                    .from(mediaTags)
                    .where(and(owner, eq(mediaTags.name, tag.name)))
                    .get();

                if (!tagIdentity) {
                    tagIdentity = db
                        .insert(mediaTags)
                        .values({ userId, mediaType, name: tag.name })
                        .returning()
                        .get()!;
                }
                if (listEntry) {
                    db.insert(tagTable)
                        .values({ listId: listEntry.id, tagId: tagIdentity.id })
                        .onConflictDoNothing()
                        .run();
                }

                return { name: tagIdentity.name } satisfies Tag;
            }

            if (action === TagAction.RENAME) {
                const existing = db
                    .select({ id: mediaTags.id })
                    .from(mediaTags)
                    .where(and(owner, eq(mediaTags.name, tag.name)))
                    .get();

                if (existing) {
                    throw rpcErrors.BAD_REQUEST({ message: "A tag with this name already exists." });
                }

                const renamed = db
                    .update(mediaTags)
                    .set({ name: tag.name })
                    .where(and(owner, eq(mediaTags.name, tag.oldName!)))
                    .returning({ name: mediaTags.name })
                    .get();

                if (renamed) {
                    dynamicListMutations.syncTagName(userId, mediaType, tag.oldName!, tag.name);
                }

                return renamed;
            }

            const tagIdentity = db
                .select({ id: mediaTags.id, name: mediaTags.name })
                .from(mediaTags)
                .where(and(owner, eq(mediaTags.name, tag.name)))
                .get();

            if (!tagIdentity) return;

            if (action === TagAction.DELETE_ONE) {
                db.delete(tagTable)
                    .where(and(
                        eq(tagTable.tagId, tagIdentity.id),
                        eq(tagTable.listId, listEntry!.id),
                    )).run();
            }
            else {
                db.delete(mediaTags)
                    .where(eq(mediaTags.id, tagIdentity.id))
                    .run();

                dynamicListMutations.syncTagName(userId, mediaType, tagIdentity.name);
            }
        });
    }

    async function updateMediaEditableFields(
        mediaId: number,
        payload: EditMediaDetailsPayloadByType[TDef["identity"]["mediaType"]],
    ) {
        const parsed = editPayloadSchema.parse(payload) as EditMediaDetailsPayloadByType[TDef["identity"]["mediaType"]];

        const media = reads.findById(mediaId);
        if (!media) throw rpcErrors.NOT_FOUND();

        const { imageCover, ...fields } = parsed;
        const resolvedCover = imageCover
            ? await saveImageFromUrl({ dirSaveName: identity.coverDirectory, imageUrl: imageCover })
            : undefined;

        const details = config.buildEditableUpdate
            ? config.buildEditableUpdate(parsed, media, resolvedCover)
            : ({
                mediaData: {
                    ...fields,
                    apiId: media.apiId,
                    ...(resolvedCover ? { imageCover: resolvedCover } : {}),
                },
            } as TUpdateDetails);

        const updated = withTransaction(() => config.updateMediaWithDetails(details));
        if (!updated) throw rpcErrors.NOT_FOUND();
    }

    return {
        lockByApiId,
        editUserTag,
        updateUserMediaRow,
        bulkInsertUserMedia,
        calculateDeltaStats,
        addMediaToUserList,
        updateUserCustomCover,
        updateUserMediaDetails,
        removeMediaFromUserList,
        updateMediaEditableFields,
        updateUserMediaNotifications,
    };
}


export type MediaMutations<TDef extends AnyServerMediaDefinition = AnyServerMediaDefinition> = ReturnType<typeof createMediaMutations<TDef>>;
