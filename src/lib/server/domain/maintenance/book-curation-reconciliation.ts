import {and, asc, eq, inArray, sql} from "drizzle-orm";
import {getDbClient} from "@/lib/server/database/async-storage";
import {AuthorMergeSuggestionPayload, BookCoverSuggestionPayload, bookCurationSuggestion, BookMergeSuggestionPayload} from "@/lib/server/database/schema";


export const formatBookMergeDedupeKey = (bookIds: number[]) =>
    `book_merge:${[...new Set(bookIds)].sort((a, b) => a - b).join(",")}`;


export const formatAuthorMergeDedupeKey = (targetName: string, sourceNames: string[]) =>
    `author_merge:${[...new Set([targetName, ...sourceNames])].sort().join("|")}`;


export const formatBookCoverDedupeKey = (bookId: number, imageUrl: string) =>
    `book_cover:${bookId}:${imageUrl}`;


export const reconcileBookCurationOnBookRemoval = (removedBookIds: number[], replacementBookId?: number) => {
    if (removedBookIds.length === 0) return;

    const db = getDbClient();
    const removedIdSet = new Set(removedBookIds);

    const rows = db
        .select({
            id: bookCurationSuggestion.id,
            kind: bookCurationSuggestion.kind,
            status: bookCurationSuggestion.status,
            payload: bookCurationSuggestion.payload,
            dedupeKey: bookCurationSuggestion.dedupeKey,
        }).from(bookCurationSuggestion)
        .where(inArray(bookCurationSuggestion.kind, ["book_merge", "book_cover"]))
        .orderBy(
            asc(sql<number>`CASE ${bookCurationSuggestion.status} WHEN 'pending' THEN 0 ELSE 1 END`),
            asc(bookCurationSuggestion.id),
        ).all();

    const deleteIds: number[] = [];
    const mergeRows: { id: number; status: "pending" | "dismissed"; dedupeKey: string; payload: BookMergeSuggestionPayload }[] = [];

    for (const row of rows) {
        if (row.kind === "book_cover") {
            const payload = row.payload as BookCoverSuggestionPayload;
            if (removedIdSet.has(payload.bookId)) deleteIds.push(row.id);
        }
        else if (row.kind === "book_merge") {
            mergeRows.push({
                id: row.id,
                status: row.status,
                dedupeKey: row.dedupeKey,
                payload: row.payload as BookMergeSuggestionPayload,
            });
        }
    }

    const claimedKeys = new Set<string>();
    const affectedMerges: typeof mergeRows = [];

    for (const row of mergeRows) {
        const members = [row.payload.targetBookId, ...row.payload.sourceBookIds];
        if (members.some(id => removedIdSet.has(id))) {
            affectedMerges.push(row);
        }
        else {
            claimedKeys.add(row.dedupeKey);
        }
    }

    for (const row of affectedMerges) {
        const members = [row.payload.targetBookId, ...row.payload.sourceBookIds];
        const nextMemberIds = replacementBookId !== undefined
            ? [...new Set(members.map(id => removedIdSet.has(id) ? replacementBookId : id))].sort((a, b) => a - b)
            : members.filter(id => !removedIdSet.has(id)).sort((a, b) => a - b);

        const nextTargetBookId = removedIdSet.has(row.payload.targetBookId)
            ? (replacementBookId ?? nextMemberIds[0])
            : row.payload.targetBookId;

        const nextDedupeKey = formatBookMergeDedupeKey(nextMemberIds);
        const shouldDropDismissedOnDelete = replacementBookId === undefined && row.status === "dismissed";

        if (
            shouldDropDismissedOnDelete
            || nextMemberIds.length < 2
            || nextTargetBookId === undefined
            || claimedKeys.has(nextDedupeKey)
        ) {
            deleteIds.push(row.id);
            continue;
        }

        claimedKeys.add(nextDedupeKey);
        const nextPayload: BookMergeSuggestionPayload = {
            targetBookId: nextTargetBookId,
            sourceBookIds: nextMemberIds.filter(id => id !== nextTargetBookId),
        };

        db.update(bookCurationSuggestion)
            .set({ dedupeKey: nextDedupeKey, payload: nextPayload })
            .where(eq(bookCurationSuggestion.id, row.id))
            .run();
    }

    if (deleteIds.length > 0) {
        db.delete(bookCurationSuggestion)
            .where(inArray(bookCurationSuggestion.id, deleteIds))
            .run();
    }
};


export const reconcileBookCurationOnCoverUpdated = (bookId: number) => {
    getDbClient()
        .delete(bookCurationSuggestion)
        .where(and(
            eq(bookCurationSuggestion.kind, "book_cover"),
            sql`json_extract(${bookCurationSuggestion.payload}, '$.bookId') = ${bookId}`,
        ))
        .run();
};


export const reconcileBookCurationOnAuthorMerge = (targetName: string, sourceNames: string[]) => {
    if (sourceNames.length === 0) return;

    const db = getDbClient();
    const sourceSet = new Set(sourceNames);

    const rows = db
        .select({
            id: bookCurationSuggestion.id,
            status: bookCurationSuggestion.status,
            payload: bookCurationSuggestion.payload,
            dedupeKey: bookCurationSuggestion.dedupeKey,
        })
        .from(bookCurationSuggestion)
        .where(eq(bookCurationSuggestion.kind, "author_merge"))
        .orderBy(asc(bookCurationSuggestion.id))
        .all();

    const claimedKeys = new Set<string>();
    const pendingAffected: { id: number; payload: AuthorMergeSuggestionPayload }[] = [];

    for (const row of rows) {
        const payload = row.payload as AuthorMergeSuggestionPayload;
        const touchesSource = sourceSet.has(payload.targetName) || payload.sourceNames.some(name => sourceSet.has(name));

        if (row.status === "pending" && touchesSource) {
            pendingAffected.push({ id: row.id, payload });
        }
        else {
            claimedKeys.add(row.dedupeKey);
        }
    }

    const deleteIds: number[] = [];

    for (const { id, payload } of pendingAffected) {
        const nextTarget = sourceSet.has(payload.targetName) ? targetName : payload.targetName;
        const remappedMembers = [payload.targetName, ...payload.sourceNames]
            .map(name => sourceSet.has(name) ? targetName : name);
        const nextSources = [...new Set(remappedMembers.filter(name => name !== nextTarget))];
        const nextDedupeKey = formatAuthorMergeDedupeKey(nextTarget, nextSources);

        if (nextSources.length === 0 || claimedKeys.has(nextDedupeKey)) {
            deleteIds.push(id);
            continue;
        }

        claimedKeys.add(nextDedupeKey);
        const nextPayload: AuthorMergeSuggestionPayload = {
            targetName: nextTarget,
            sourceNames: nextSources,
        };

        db.update(bookCurationSuggestion)
            .set({ dedupeKey: nextDedupeKey, payload: nextPayload })
            .where(eq(bookCurationSuggestion.id, id))
            .run();
    }

    if (deleteIds.length > 0) {
        db.delete(bookCurationSuggestion)
            .where(inArray(bookCurationSuggestion.id, deleteIds))
            .run();
    }
};
