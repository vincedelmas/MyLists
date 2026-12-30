import {MediaType, UpdateType} from "@/shared/utils/enums";
import {booksDefinition} from "@/shared/media-definitions/books.definition";
import {formatContinueProgress, type ContinueItemFor, type ContinueProgress} from "@/client/components/continue/continue.utils";


export function getBooksContinueProgress(item: ContinueItemFor<typeof MediaType.BOOKS>): ContinueProgress {
    const value = item.actualPage ?? 0;
    const update = booksDefinition.continue.getUpdate(item);
    const nextPage = update?.type === UpdateType.PAGE ? update.actualPage : value;

    const remaining = Math.max(0, item.pages - value);

    return {
        value,
        total: item.pages || null,
        remaining: item.pages ? remaining : null,
        update: update ? { payload: update } : null,
        label: formatContinueProgress(
            `${value}/${item.pages || "?"} pp`,
            item.pages ? remaining * booksDefinition.progress.timing.minutesPerUnit : null,
        ),
        actionLabel: update?.type === UpdateType.STATUS ? "Mark completed" : nextPage > value
            ? `+ ${nextPage - value} ${nextPage - value === 1 ? "page" : "pages"}`
            : item.pages ? "Progress limit reached" : "Page count unknown",
    };
}
