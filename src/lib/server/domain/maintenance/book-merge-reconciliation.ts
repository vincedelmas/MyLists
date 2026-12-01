import {and, asc, eq, inArray, sql} from "drizzle-orm";
import {getDbClient} from "@/lib/server/database/async-storage";
import {bookMergeSuggestion, bookMergeSuggestionBook} from "@/lib/server/database/schema";


type DbClient = ReturnType<typeof getDbClient>;


export const formatBookMergeGroupKey = (bookIds: number[]) => [...new Set(bookIds)].sort((a, b) => a - b).join(",");


export const getBookMergeSuggestionBookIdsMap = (db: DbClient, suggestionIds: number[]) => {
    const bookIdsBySuggestion = new Map<number, number[]>();
    if (suggestionIds.length === 0) return bookIdsBySuggestion;

    const links = db
        .select({
            bookId: bookMergeSuggestionBook.bookId,
            suggestionId: bookMergeSuggestionBook.suggestionId,
        })
        .from(bookMergeSuggestionBook)
        .where(inArray(bookMergeSuggestionBook.suggestionId, suggestionIds))
        .all();

    for (const link of links) {
        const list = bookIdsBySuggestion.get(link.suggestionId) ?? [];
        list.push(link.bookId);
        bookIdsBySuggestion.set(link.suggestionId, list);
    }

    return bookIdsBySuggestion;
};


export const reconcileBookMergeSuggestionsOnBookRemoval = (removedBookIds: number[], replacementBookId?: number) => {
    if (removedBookIds.length === 0) return;

    const db = getDbClient();
    const removedIdSet = new Set(removedBookIds);

    const affectedSuggestionIds = db
        .selectDistinct({ suggestionId: bookMergeSuggestionBook.suggestionId })
        .from(bookMergeSuggestionBook)
        .where(inArray(bookMergeSuggestionBook.bookId, removedBookIds))
        .all()
        .map(row => row.suggestionId);

    if (affectedSuggestionIds.length === 0) return;

    const affectedSuggestions = db
        .select({
            id: bookMergeSuggestion.id,
            status: bookMergeSuggestion.status,
            targetBookId: bookMergeSuggestion.targetBookId,
        })
        .from(bookMergeSuggestion)
        .where(inArray(bookMergeSuggestion.id, affectedSuggestionIds))
        .orderBy(asc(sql<number>`CASE ${bookMergeSuggestion.status} WHEN 'pending' THEN 0 ELSE 1 END`), asc(bookMergeSuggestion.id))
        .all();

    const memberIdsBySuggestion = getBookMergeSuggestionBookIdsMap(db, affectedSuggestionIds);

    const remappedSuggestions = affectedSuggestions.map(suggestion => {
        const members = memberIdsBySuggestion.get(suggestion.id) ?? [];
        const nextMemberIds = replacementBookId !== undefined
            ? [...new Set(members.map(id => removedIdSet.has(id) ? replacementBookId : id))].sort((a, b) => a - b)
            : members.filter(id => !removedIdSet.has(id)).sort((a, b) => a - b);

        const nextTargetBookId = removedIdSet.has(suggestion.targetBookId)
            ? (replacementBookId ?? nextMemberIds[0])
            : suggestion.targetBookId;

        return {
            ...suggestion,
            nextMemberIds,
            nextTargetBookId,
            nextGroupKey: formatBookMergeGroupKey(nextMemberIds),
        };
    });

    const candidateGroupKeys = [...new Set(
        remappedSuggestions
            .filter(suggestion => suggestion.nextMemberIds.length >= 2)
            .map(suggestion => suggestion.nextGroupKey),
    )];

    const claimedGroupKeys = new Set(
        candidateGroupKeys.length > 0
            ? db.select({ groupKey: bookMergeSuggestion.groupKey })
                .from(bookMergeSuggestion)
                .where(inArray(bookMergeSuggestion.groupKey, candidateGroupKeys))
                .all()
                .map(row => row.groupKey)
            : [],
    );

    const deleteSuggestionIds: number[] = [];
    for (const suggestion of remappedSuggestions) {
        const shouldDropDismissedOnDelete = replacementBookId === undefined && suggestion.status === "dismissed";
        if (
            shouldDropDismissedOnDelete
            || suggestion.nextMemberIds.length < 2
            || suggestion.nextTargetBookId === undefined
            || claimedGroupKeys.has(suggestion.nextGroupKey)
        ) {
            deleteSuggestionIds.push(suggestion.id);
            continue;
        }

        claimedGroupKeys.add(suggestion.nextGroupKey);
        db.update(bookMergeSuggestion)
            .set({
                groupKey: suggestion.nextGroupKey,
                targetBookId: suggestion.nextTargetBookId,
            })
            .where(eq(bookMergeSuggestion.id, suggestion.id))
            .run();

        db.delete(bookMergeSuggestionBook)
            .where(and(
                eq(bookMergeSuggestionBook.suggestionId, suggestion.id),
                inArray(bookMergeSuggestionBook.bookId, removedBookIds),
            ))
            .run();

        if (replacementBookId !== undefined) {
            db.insert(bookMergeSuggestionBook)
                .values({ suggestionId: suggestion.id, bookId: replacementBookId })
                .onConflictDoNothing()
                .run();
        }
    }

    if (deleteSuggestionIds.length > 0) {
        db.delete(bookMergeSuggestion)
            .where(inArray(bookMergeSuggestion.id, deleteSuggestionIds))
            .run();
    }
};
