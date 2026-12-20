import {useState} from "react";
import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import type {CommunitySearch} from "@/lib/schemas/collections.schema";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {List, ListOrdered, Pin} from "lucide-react";
import {formatNumber} from "@/lib/utils/formatting/number";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {ActionsMenu} from "@/lib/client/components/general/ActionsMenu";
import {ProfileIcon} from "@/lib/client/components/general/ProfileIcon";
import {ListCoverStrip} from "@/lib/client/components/lists/ListCoverStrip";
import {OverflowBadges} from "@/lib/client/components/general/OverflowBadges";
import type {CollectionSummaryData} from "@/lib/client/react-query/query-options";
import {CollectionStats} from "@/lib/client/components/collections/CollectionStats";
import {createMediaTypeBadges} from "@/lib/client/components/lists/MediaTypeBadges";
import {CollectionActions} from "@/lib/client/components/collections/CollectionActions";
import {navigationCardClassName} from "@/lib/client/components/general/NavigationArrow";
import {SharedLinkIcon, ShareListDialog, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";


interface CollectionCardProps {
    showOwner?: boolean;
    collection: CollectionSummaryData;
    communitySearch?: CommunitySearch;
}


export const CollectionCard = ({ collection, communitySearch, showOwner = true }: CollectionCardProps) => {
    const { currentUser } = useAuth();
    const [shareOpen, setShareOpen] = useState(false);
    const isOwner = currentUser?.id === collection.ownerId;
    const isShared = useIsTargetShared({ targetKind: "collection", collectionId: collection.id }, isOwner);
    const canManage = isOwner || collection.capabilities.edit || collection.capabilities.delete;
    const manageCollectionActions = canManage && (
        <ActionsMenu label={`Actions for ${collection.title}`}>
            <CollectionActions
                isShared={isShared}
                collection={collection}
                fromCommunity={communitySearch}
                capabilities={collection.capabilities}
                onShare={isOwner ? () => setShareOpen(true) : undefined}
            />
        </ActionsMenu>
    );

    return (
        <>
            <Card role="article" className={cn(navigationCardClassName, "relative min-w-0 gap-0 py-0 sm:flex-row")} aria-label={collection.title}>
                <Link
                    to="/lists/collections/$collectionId"
                    aria-label={`Open ${collection.title}`}
                    params={{ collectionId: collection.id }}
                    search={{ fromCommunity: communitySearch }}
                    className="absolute inset-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
                <ListCoverStrip
                    covers={collection.previews.map(preview => ({
                        mediaId: preview.mediaId,
                        mediaType: preview.mediaType,
                        imageCover: preview.mediaCover,
                    }))}
                />
                <div className="pointer-events-none flex min-w-0 flex-1 flex-col gap-3 py-4 sm:py-5">
                    <CardHeader className="min-w-0 gap-y-2" title={collection.title}>
                        <CardTitle className="flex min-w-0 items-center gap-2">
                            {collection.profilePosition !== null &&
                                <Pin
                                    aria-label="Pinned to profile"
                                    className="size-3.5 shrink-0 fill-brand/20 text-brand"
                                />
                            }
                            {isShared && <SharedLinkIcon/>}
                            <span className="truncate">
                                {collection.title}
                            </span>
                        </CardTitle>
                        <CardDescription>
                            {formatNumber(collection.itemsCount)} media
                        </CardDescription>
                        {canManage &&
                            <CardAction className="pointer-events-auto relative">
                                {manageCollectionActions}
                            </CardAction>
                        }
                    </CardHeader>
                    <CardContent className="flex min-w-0 flex-col gap-3">
                        <OverflowBadges
                            label="Collection details"
                            itemLabel="collection detail"
                            overflowTitle="More collection details"
                            badges={[
                                ...createMediaTypeBadges(collection.mediaTypes),
                                {
                                    key: "order",
                                    content: <>{collection.ordered ? <ListOrdered/> : <List/>}<span>{collection.ordered ? "Ranked" : "Unranked"}</span></>,
                                },
                                {
                                    key: "privacy",
                                    content: <><PrivacyIcon type={collection.privacy}/><span>{collection.privacy}</span></>,
                                },
                            ]}
                        />
                        <p className="h-4 truncate text-xs text-muted-foreground" title={collection.description ?? undefined}>
                            {collection.description}
                        </p>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                            {showOwner &&
                                <Link
                                    to="/profile/$username"
                                    params={{ username: collection.ownerName }}
                                    className="pointer-events-auto relative flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-brand"
                                >
                                    <ProfileIcon
                                        className="size-6"
                                        fallbackSize="text-[10px]"
                                        user={{ image: collection.ownerImage, name: collection.ownerName }}
                                    />
                                    <span className="truncate">{collection.ownerName}</span>
                                </Link>
                            }
                            <CollectionStats
                                collection={collection}
                            />
                        </div>
                    </CardContent>
                </div>
            </Card>
            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={collection.title}
                    onOpenChange={setShareOpen}
                    collectionPrivacy={collection.privacy}
                    target={{ targetKind: "collection", collectionId: collection.id }}
                />
            }
        </>
    );
};
