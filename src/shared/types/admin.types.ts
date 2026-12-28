import type {getMissingCovers} from "@/server/domain/admin/admin-covers.reads";
import type {getBookCurationInbox} from "@/server/domain/admin/admin-book-curation.reads";
import type {mergeAuthorsChecked, mergeBooksAndRecomputeStats} from "@/server/domain/admin/admin-book-curation.mutations";


type BookCurationInbox = ReturnType<typeof getBookCurationInbox>;

export type AdminMissingCoverMedia = ReturnType<typeof getMissingCovers>["items"][number];
export type AdminBookMergeResult = ReturnType<typeof mergeBooksAndRecomputeStats>;
export type AdminAuthorMergeResult = ReturnType<typeof mergeAuthorsChecked>;
export type AdminBookMergeItem = Extract<BookCurationInbox, { kind: "catalog" }>["items"][number];
export type AdminAuthorMergeSuggestion = Extract<BookCurationInbox, { kind: "author-merges" }>["items"][number];
export type AdminAuthorVariant = AdminAuthorMergeSuggestion["sources"][number];
export type AdminBookCurationEditItem = Extract<BookCurationInbox, { kind: "edits" }>["items"][number];
