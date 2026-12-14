import {useState} from "react";
import {Link2, Pin} from "lucide-react";
import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import type {MediaType} from "@/lib/utils/enums";
import {formatNumber} from "@/lib/utils/formatting/number";
import {ActionsMenu} from "@/lib/client/components/general/ActionsMenu";
import {ListCoverStrip} from "@/lib/client/components/lists/ListCoverStrip";
import {ShareListDialog} from "@/lib/client/components/lists/ShareListDialog";
import {navigationCardClassName} from "@/lib/client/components/general/NavigationArrow";
import {DynamicListBadges} from "@/lib/client/components/dynamic-lists/DynamicListBadges";
import {DynamicListActions} from "@/lib/client/components/dynamic-lists/DynamicListActions";
import {Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {dynamicListSummaryOptions, type DynamicListRecord, type DynamicListSummary} from "@/lib/client/react-query/query-options/dynamic-lists.options";


type DynamicListCardProps = { view: DynamicListRecord; activeMediaTypes: readonly MediaType[]; isShared?: boolean }
    & ({ isOwner?: true; preview?: DynamicListSummary } | { isOwner: boolean; preview: DynamicListSummary });


export const DynamicListCard = ({ view, activeMediaTypes, isOwner = true, isShared = false, preview: suppliedPreview }: DynamicListCardProps) => {
    const [shareOpen, setShareOpen] = useState(false);
    const previewQuery = useQuery({ ...dynamicListSummaryOptions(view.spec), enabled: isOwner && suppliedPreview === undefined });

    const preview = suppliedPreview ?? previewQuery.data;

    const countLabel = preview
        ? `${formatNumber(preview.total)} media`
        : previewQuery.isError ? "Count unavailable" : "Loading media…";

    return (
        <>
            <Card className={cn(navigationCardClassName, "relative min-w-0 gap-0 py-0 sm:flex-row")} role="article">
                <Link
                    search={{ page: 1 }}
                    to="/lists/dynamic/$listId"
                    params={{ listId: view.id }}
                    aria-label={view.spec.title}
                    className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
                <ListCoverStrip
                    covers={preview?.covers ?? []}
                />
                <div className="pointer-events-none flex min-w-0 flex-1 flex-col gap-3 py-4 sm:py-5">
                    <CardHeader className="min-w-0 gap-y-2" title={view.spec.title}>
                        <CardTitle className="flex min-w-0 items-center gap-2">
                            {view.profilePosition !== null &&
                                <Pin className="size-3.5 shrink-0 fill-brand/20 text-brand"/>
                            }
                            {isShared &&
                                <Link2
                                    aria-label="Shared via link"
                                    className="size-3.5 shrink-0 text-brand"
                                />
                            }
                            <span className="truncate">
                            {view.spec.title}
                        </span>
                        </CardTitle>
                        <CardDescription>
                            {countLabel}
                        </CardDescription>

                        {isOwner &&
                            <CardAction className="pointer-events-auto relative">
                                <ActionsMenu label={`Actions for ${view.spec.title}`}>
                                    <DynamicListActions
                                        view={view}
                                        isShared={isShared}
                                        onShare={() => setShareOpen(true)}
                                    />
                                </ActionsMenu>
                            </CardAction>
                        }
                    </CardHeader>
                    <CardContent className="min-w-0">
                        <DynamicListBadges
                            spec={view.spec}
                            tagNames={view.tagNames}
                            activeMediaTypes={activeMediaTypes}
                        />
                    </CardContent>
                </div>
            </Card>
            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={view.spec.title}
                    onOpenChange={setShareOpen}
                    canonicalPath={`/lists/dynamic/${view.id}`}
                    target={{ targetKind: "dynamic", dynamicListId: view.id }}
                />
            }
        </>
    );
};
