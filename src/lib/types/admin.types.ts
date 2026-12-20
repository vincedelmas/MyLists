import type {AdminService} from "@/lib/server/domain/admin/admin.service";
import type {AdminCoversRepository} from "@/lib/server/domain/admin/admin-covers.repository";
import type {AdminBookCurationRepository} from "@/lib/server/domain/admin/admin-book-curation.repository";


type BookCurationInbox = Awaited<ReturnType<typeof AdminBookCurationRepository.getBookCurationInbox>>;

export type AdminMissingCoverMedia = Awaited<ReturnType<typeof AdminCoversRepository.getMissingCovers>>["items"][number];
export type AdminBookMergeResult = ReturnType<AdminService["mergeBooks"]>;
export type AdminAuthorMergeResult = ReturnType<AdminService["mergeAuthors"]>;
export type AdminBookMergeItem = Extract<BookCurationInbox, { kind: "catalog" }>["items"][number];
export type AdminAuthorMergeSuggestion = Extract<BookCurationInbox, { kind: "author-merges" }>["items"][number];
export type AdminAuthorVariant = AdminAuthorMergeSuggestion["sources"][number];
export type AdminBookCurationEditItem = Extract<BookCurationInbox, { kind: "edits" }>["items"][number];
