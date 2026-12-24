import {Link} from "@tanstack/react-router";
import {UpdateType} from "@/shared/utils/enums";
import {ArrowUpRight, Play} from "lucide-react";
import {useAuth} from "@/client/hooks/use-auth";
import {toItemKey} from "@/shared/utils/media/item-key";
import {buttonVariants} from "@/client/components/ui/button";
import {ContinueCard} from "@/client/components/continue/ContinueCard";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {useContinueOrder} from "@/client/components/continue/continue-items";
import type {ContinueItem} from "@/client/react-query/query-options/continue.options";


export const ContinuePreview = ({ items, isCurrent }: { items: ContinueItem[]; isCurrent: boolean }) => {
    const { currentUser } = useAuth();
    const orderedItems = useContinueOrder(items);
    const active = orderedItems.filter(item => getMediaDefinition(item.mediaType).continue.getUpdate(item)?.type !== UpdateType.STATUS);

    if (active.length === 0) return null;

    return (
        <section aria-labelledby="continue-preview-title" className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                    <h2 id="continue-preview-title" className="flex items-center gap-2 text-sm font-semibold">
                        <Play className="size-4 text-brand"/>
                        {isCurrent ? "Continue" : "In progress"}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        Currently watching, reading, or playing
                    </p>
                </div>
                {isCurrent &&
                    <Link
                        to="/lists/continue/$username"
                        params={{ username: currentUser!.name }}
                        className={buttonVariants({ variant: "hover", size: "sm" })}
                    >
                        View all
                        <ArrowUpRight data-icon="inline-end"/>
                    </Link>
                }
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-6 lg:grid-cols-5 max-sm:grid-flow-col max-sm:grid-cols-none
            max-sm:auto-cols-[calc((100%-0.75rem)/2)] max-sm:overflow-x-auto max-sm:pb-2 scrollbar-thin">
                {active.slice(0, 5).map(item =>
                    <ContinueCard
                        item={item}
                        readOnly={!isCurrent}
                        key={toItemKey(item)}
                    />
                )}
            </div>
        </section>
    );
};
