import {useAuth} from "@/lib/client/hooks/use-auth";
import {Badge} from "@/lib/client/components/ui/badge";
import {useSuspenseQuery} from "@tanstack/react-query";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {createFileRoute, Link} from "@tanstack/react-router";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {RelativeTime} from "@/lib/client/components/general/RelativeTime";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {SectionHeader} from "@/lib/client/components/general/SectionHeader";
import {Copy, ExternalLink, Layers3, Link2, ListOrdered, RefreshCw, Trash2} from "lucide-react";
import {buildShareUrl, copyUrlToClipboard, isSharedTargetPublic} from "@/lib/client/components/lists/ShareListDialog";
import {Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle} from "@/lib/client/components/ui/empty";
import {ownSharedLinksOptions, type OwnSharedLinkItem} from "@/lib/client/react-query/query-options/shared-links.options";
import {
    useRegenerateSharedLinkMutation,
    useRevokeAllSharedLinksMutation,
    useRevokeSharedLinkMutation,
} from "@/lib/client/react-query/query-mutations/shared-links.mutations";


export const Route = createFileRoute("/_main/_private/settings/_layout/shared-links")({
    loader: ({ context }) => {
        return context.queryClient.query({ ...ownSharedLinksOptions, staleTime: "static" });
    },
    component: SharedLinksSettingsPage,
});


const KIND_LABELS: Record<OwnSharedLinkItem["targetKind"], string> = {
    dynamic: "Dynamic list",
    collection: "Collection",
    tracking: "Tracking list",
};


function SharedLinksSettingsPage() {
    const confirm = useConfirm();
    const { currentUser } = useAuth();
    const revokeMutation = useRevokeSharedLinkMutation();
    const links = useSuspenseQuery(ownSharedLinksOptions).data;
    const revokeAllMutation = useRevokeAllSharedLinksMutation();
    const regenerateMutation = useRegenerateSharedLinkMutation();

    const username = currentUser!.name;
    const accountPrivacy = currentUser!.privacy;
    const anyPending = revokeMutation.isPending || regenerateMutation.isPending || revokeAllMutation.isPending;

    const handleRegenerate = async (link: OwnSharedLinkItem) => {
        await confirm({
            title: "Regenerate share link?",
            confirmLabel: "Regenerate link",
            onConfirm: () => regenerateMutation.mutateAsync(link.id),
            description: `Anyone using the current link for "${link.title}" will immediately lose access.`,
        });
    };

    const handleRevoke = async (link: OwnSharedLinkItem) => {
        await confirm({
            variant: "destructive",
            confirmLabel: "Revoke link",
            title: "Revoke this share link?",
            onConfirm: () => revokeMutation.mutateAsync(link.id),
            description: `People using this link will immediately lose access to "${link.title}".`,
        });
    };

    const handleRevokeAll = async () => {
        await confirm({
            variant: "destructive",
            confirmLabel: "Revoke all",
            title: "Revoke all share links?",
            onConfirm: () => revokeAllMutation.mutateAsync(undefined),
            description: `All ${links.length} active share links will stop working immediately.`,
        });
    };

    return (
        <div className="flex w-full max-w-3xl flex-col gap-6">
            <section className="space-y-4">
                <SectionHeader
                    title="Shared Links"
                    description="Secret links grant read-only access to a specific tracking list, dynamic list, or collection
                    without requiring a MyLists account."
                    action={
                        <div className="flex items-center gap-2">
                            <Badge variant="secondary">
                                {links.length} active
                            </Badge>
                            {links.length > 1 &&
                                <LoadingButton
                                    size="sm"
                                    disabled={anyPending}
                                    variant="destructiveGhost"
                                    isLoading={revokeAllMutation.isPending}
                                    icon={<Trash2 data-icon="inline-start"/>}
                                    onClick={() => void handleRevokeAll()}
                                >
                                    Revoke all
                                </LoadingButton>
                            }
                        </div>
                    }
                />

                {links.length === 0 ?
                    <Empty className="border py-10">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <Link2/>
                            </EmptyMedia>
                            <EmptyTitle>
                                No active share links
                            </EmptyTitle>
                            <EmptyDescription>
                                Open any tracking list, dynamic list, or collection and open its actions menu to share it via a secret link.
                            </EmptyDescription>
                        </EmptyHeader>
                        <EmptyContent>
                            <Link
                                to="/lists/$username"
                                params={{ username }}
                                className={buttonVariants({ variant: "outline", size: "sm" })}
                            >
                                Go to lists & collections
                            </Link>
                        </EmptyContent>
                    </Empty>
                    :
                    <div className="divide-y rounded-xl border bg-card">
                        {links.map((link) => {
                            const shareUrl = buildShareUrl(link.token);
                            const alreadyPublic = isSharedTargetPublic(link.targetKind, accountPrivacy, link.collectionPrivacy);

                            return (
                                <div
                                    key={link.id}
                                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                                >
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            {link.targetKind === "tracking" && link.mediaType &&
                                                <MainThemeIcon type={link.mediaType} size={15}/>
                                            }

                                            {link.targetKind === "dynamic" &&
                                                <Layers3 className="size-4 shrink-0 text-brand"/>
                                            }

                                            {link.targetKind === "collection" &&
                                                <ListOrdered className="size-4 shrink-0 text-brand"/>
                                            }

                                            <TargetLink
                                                link={link}
                                                username={username}
                                            />

                                            <Badge variant="outline">
                                                {KIND_LABELS[link.targetKind]}
                                            </Badge>

                                            {!link.isTargetActive &&
                                                <Badge variant="warning">
                                                    Paused · list inactive
                                                </Badge>
                                            }

                                            {alreadyPublic &&
                                                <Badge variant="secondary">
                                                    Already public
                                                </Badge>
                                            }
                                        </div>

                                        <p className="truncate font-mono text-xs text-muted-foreground">
                                            {shareUrl}
                                        </p>

                                        <RelativeTime
                                            prefix="Created "
                                            date={link.createdAt}
                                            className="text-[11px] text-muted-foreground/80"
                                        />
                                    </div>

                                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={anyPending}
                                            onClick={() => void copyUrlToClipboard(shareUrl)}
                                        >
                                            <Copy data-icon="inline-start"/>
                                            Copy
                                        </Button>

                                        {link.isTargetActive &&
                                            <a
                                                href={shareUrl}
                                                target="_blank"
                                                rel="noreferrer"
                                                aria-label={`Open shared link for ${link.title}`}
                                                className={buttonVariants({ variant: "outline", size: "icon" })}
                                            >
                                                <ExternalLink className="size-3.5"/>
                                            </a>
                                        }

                                        <LoadingButton
                                            size="icon"
                                            variant="outline"
                                            disabled={anyPending}
                                            title="Regenerate link"
                                            icon={<RefreshCw className="size-3.5"/>}
                                            onClick={() => void handleRegenerate(link)}
                                            aria-label={`Regenerate share link for ${link.title}`}
                                            isLoading={regenerateMutation.isPending && regenerateMutation.variables === link.id}
                                        />

                                        <LoadingButton
                                            size="icon"
                                            title="Revoke link"
                                            disabled={anyPending}
                                            variant="destructiveGhost"
                                            icon={<Trash2 className="size-3.5"/>}
                                            onClick={() => void handleRevoke(link)}
                                            aria-label={`Revoke share link for ${link.title}`}
                                            isLoading={revokeMutation.isPending && revokeMutation.variables === link.id}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                }
            </section>
        </div>
    );
}


function TargetLink({ link, username }: { link: OwnSharedLinkItem; username: string }) {
    const className = "truncate text-sm font-medium text-foreground transition-colors hover:text-brand";

    if (link.targetKind === "tracking" && link.mediaType) {
        if (!link.isTargetActive) {
            return (
                <span className="truncate text-sm font-medium text-muted-foreground">
                    {link.title}
                </span>
            );
        }

        return (
            <Link className={className} to="/lists/tracking/$mediaType/$username" params={{ mediaType: link.mediaType, username }}>
                {link.title}
            </Link>
        );
    }

    if (link.targetKind === "dynamic" && link.dynamicListId) {
        return (
            <Link className={className} to="/lists/dynamic/$listId" params={{ listId: link.dynamicListId }}>
                {link.title}
            </Link>
        );
    }

    return (
        <Link className={className} to="/lists/collections/$collectionId" params={{ collectionId: link.collectionId! }}>
            {link.title}
        </Link>
    );
}
