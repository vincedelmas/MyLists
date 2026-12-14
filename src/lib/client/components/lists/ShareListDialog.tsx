import {useState} from "react";
import {clientEnv} from "@/env/client";
import {Link} from "@tanstack/react-router";
import {PrivacyType} from "@/lib/utils/enums";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {toast} from "@/lib/client/components/ui/toast";
import {Badge} from "@/lib/client/components/ui/badge";
import {Switch} from "@/lib/client/components/ui/switch";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import type {SharedLinkTarget} from "@/lib/schemas/shared-links.schema";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {Check, Copy, ExternalLink, Info, Link2, RefreshCw, Share2, Trash2} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/lib/client/components/ui/dialog";
import {findMatchingSharedLink, ownSharedLinksOptions} from "@/lib/client/react-query/query-options/shared-links.options";
import {
    useEnableSharedLinkMutation,
    useRegenerateSharedLinkMutation,
    useRevokeSharedLinkMutation,
} from "@/lib/client/react-query/query-mutations/shared-links.mutations";


export const buildShareUrl = (token: string) => new URL(`/share/${token}`, clientEnv.VITE_BASE_URL).href;


export const copyUrlToClipboard = async (url: string) => {
    try {
        await navigator.clipboard.writeText(url);
        toast.add({ title: "Link copied to clipboard.", type: "success" });
        return true;
    }
    catch {
        toast.add({ title: "Select and copy the link manually.", type: "warning" });
        return false;
    }
};


const getVisibilitySummary = (targetKind: SharedLinkTarget["targetKind"], accountPrivacy: PrivacyType, collectionPrivacy?: PrivacyType) => {
    if (targetKind === "collection") {
        if (collectionPrivacy === PrivacyType.PUBLIC) {
            return {
                isPublic: true,
                label: "Public collection",
                privacy: PrivacyType.PUBLIC,
                description: "Visible to everyone by direct link and in community discovery.",
            };
        }

        if (collectionPrivacy === PrivacyType.PRIVATE) {
            return {
                isPublic: false,
                label: "Only Me",
                privacy: PrivacyType.PRIVATE,
                description: "Visible only to you on MyLists.",
            };
        }

        if (accountPrivacy === PrivacyType.PUBLIC) {
            return {
                isPublic: true,
                privacy: PrivacyType.PUBLIC,
                label: "Profile Only (Public account)",
                description: "Hidden from community discovery, but anyone can view it because your account is public.",
            };
        }

        return {
            isPublic: false,
            privacy: accountPrivacy,
            label: accountPrivacy === PrivacyType.RESTRICTED ? "Profile Only (Restricted)" : "Profile Only (Private)",
            description: accountPrivacy === PrivacyType.RESTRICTED
                ? "Normally visible only to signed-in MyLists users."
                : "Normally visible only to your approved followers.",
        };
    }

    if (accountPrivacy === PrivacyType.PUBLIC) {
        return {
            isPublic: true,
            label: "Public account",
            privacy: PrivacyType.PUBLIC,
            description: "Anyone can already view this list using its normal link.",
        };
    }

    if (accountPrivacy === PrivacyType.RESTRICTED) {
        return {
            isPublic: false,
            label: "Restricted account",
            privacy: PrivacyType.RESTRICTED,
            description: "Normally visible only to signed-in MyLists users.",
        };
    }

    return {
        isPublic: false,
        label: "Private account",
        privacy: PrivacyType.PRIVATE,
        description: "Normally visible only to your approved followers.",
    };
};


interface ShareListProps {
    title: string;
    canonicalPath: string;
    target: SharedLinkTarget;
    collectionPrivacy?: PrivacyType;
}


interface ShareListDialogProps extends ShareListProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
}


const ShareListDialog = ({ open, onOpenChange, target, title, canonicalPath, collectionPrivacy }: ShareListDialogProps) => {
    const confirm = useConfirm();
    const { currentUser } = useAuth();
    const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

    const linksQuery = useQuery({ ...ownSharedLinksOptions, enabled: open && Boolean(currentUser) });

    const enableMutation = useEnableSharedLinkMutation();
    const revokeMutation = useRevokeSharedLinkMutation();
    const regenerateMutation = useRegenerateSharedLinkMutation();

    if (!currentUser) return null;

    const activeLink = findMatchingSharedLink(linksQuery.data, target);
    const visibility = getVisibilitySummary(target.targetKind, currentUser.privacy, collectionPrivacy);
    const canonicalUrl = new URL(canonicalPath, clientEnv.VITE_BASE_URL).href;

    const shareUrl = activeLink ? buildShareUrl(activeLink.token) : null;
    const isMutating = enableMutation.isPending || revokeMutation.isPending || regenerateMutation.isPending;

    const handleCopy = async (url: string) => {
        if (await copyUrlToClipboard(url)) {
            setCopiedUrl(url);
            setTimeout(() => setCopiedUrl((prev) => (prev === url ? null : prev)), 2000);
        }
    };

    const handleToggleSecretLink = (checked: boolean) => {
        if (checked) {
            enableMutation.mutate(target);
            return;
        }

        if (activeLink) {
            revokeMutation.mutate(activeLink.id);
        }
    };

    const handleRegenerate = async () => {
        if (!activeLink) return;
        await confirm({
            title: "Regenerate share link?",
            confirmLabel: "Regenerate link",
            onConfirm: () => regenerateMutation.mutateAsync(activeLink.id),
            description: "Anyone using the current link will immediately lose access. You will need to share the new link.",
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 pr-8">
                        <Share2 className="size-4 shrink-0 text-brand"/>
                        <span className="truncate">Share {title}</span>
                    </DialogTitle>
                    <DialogDescription className="flex flex-wrap items-center gap-2 pt-0.5">
                        <Badge variant="outline">
                            <PrivacyIcon
                                className="size-3.5"
                                type={visibility.privacy}
                            />
                            {visibility.label}
                        </Badge>
                        <span>{visibility.description}</span>
                    </DialogDescription>
                </DialogHeader>

                {linksQuery.isPending ?
                    <div className="flex items-center justify-center py-8 text-muted-foreground">
                        <Spinner/>
                    </div>
                    : visibility.isPublic ?
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                                <code className="min-w-0 flex-1 select-all truncate font-mono text-xs text-foreground">
                                    {canonicalUrl}
                                </code>
                                <Button size="sm" variant="outline" onClick={() => void handleCopy(canonicalUrl)}>
                                    {copiedUrl === canonicalUrl
                                        ? <Check data-icon="inline-start"/>
                                        : <Copy data-icon="inline-start"/>
                                    }
                                    {copiedUrl === canonicalUrl
                                        ? "Copied"
                                        : "Copy link"
                                    }
                                </Button>
                            </div>

                            {activeLink &&
                                <Alert variant="warning">
                                    <Info/>
                                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <span>An older secret share link is still active for this list.</span>
                                        <LoadingButton
                                            size="xs"
                                            variant="outline"
                                            isLoading={revokeMutation.isPending}
                                            icon={<Trash2 data-icon="inline-start"/>}
                                            onClick={() => revokeMutation.mutate(activeLink.id)}
                                        >
                                            Revoke secret link
                                        </LoadingButton>
                                    </AlertDescription>
                                </Alert>
                            }
                        </div>
                        :
                        <div className="flex flex-col gap-4">
                            <div className="flex items-start justify-between gap-4 rounded-lg border bg-card p-3.5">
                                <div className="space-y-1">
                                    <label htmlFor="share-secret-link-toggle" className="text-sm font-medium text-foreground">
                                        Share via secret link
                                    </label>
                                    <p className="text-xs text-muted-foreground">
                                        Anyone with this link can view this list in read-only mode, even without a MyLists account.
                                    </p>
                                </div>
                                <Switch
                                    disabled={isMutating}
                                    id="share-secret-link-toggle"
                                    checked={Boolean(activeLink)}
                                    aria-label="Enable secret share link"
                                    onCheckedChange={handleToggleSecretLink}
                                />
                            </div>

                            {activeLink && shareUrl &&
                                <div className="flex flex-col gap-3">
                                    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
                                        <Link2 className="size-3.5 shrink-0 text-brand" aria-hidden="true"/>
                                        <code className="min-w-0 flex-1 select-all truncate font-mono text-xs text-foreground">
                                            {shareUrl}
                                        </code>
                                        <Button size="sm" variant="outline" onClick={() => void handleCopy(shareUrl)}>
                                            {copiedUrl === shareUrl ? <Check data-icon="inline-start"/> : <Copy data-icon="inline-start"/>}
                                            {copiedUrl === shareUrl ? "Copied" : "Copy"}
                                        </Button>
                                        <a
                                            href={shareUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            aria-label="Open shared link in a new tab"
                                            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                                        >
                                            <ExternalLink className="size-3.5"/>
                                        </a>
                                    </div>

                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                        {target.targetKind === "collection"
                                            ? "Visitors see the titles and collection notes in this collection. Updates automatically as you edit."
                                            : "Visitors see your statuses, ratings, progress, tags, and comments for titles in this list. Updates automatically."
                                        }
                                    </p>

                                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                                        <LoadingButton
                                            size="sm"
                                            variant="outline"
                                            disabled={isMutating}
                                            isLoading={regenerateMutation.isPending}
                                            icon={<RefreshCw data-icon="inline-start"/>}
                                            onClick={() => void handleRegenerate()}
                                        >
                                            Regenerate link
                                        </LoadingButton>
                                        <Link
                                            to="/settings/shared-links"
                                            onClick={() => onOpenChange(false)}
                                            className="text-xs text-muted-foreground underline-offset-4 transition-colors
                                            hover:text-foreground hover:underline"
                                        >
                                            Manage all shared links
                                        </Link>
                                    </div>
                                </div>
                            }
                        </div>
                }
            </DialogContent>
        </Dialog>
    );
};


export const ShareListButton = (props: ShareListProps) => {
    const { currentUser } = useAuth();
    const [open, setOpen] = useState(false);
    const linksQuery = useQuery({ ...ownSharedLinksOptions, enabled: Boolean(currentUser) });

    if (!currentUser) return null;

    const isShared = Boolean(findMatchingSharedLink(linksQuery.data, props.target));

    return (
        <>
            <Button
                size="default"
                variant="outline"
                onClick={() => setOpen(true)}
                className={isShared ? "border-brand/40 text-brand hover:text-brand" : undefined}
                aria-label={isShared ? `Shared link active for ${props.title}` : `Share ${props.title}`}
            >
                {isShared
                    ? <Link2 data-icon="inline-start"/>
                    : <Share2 data-icon="inline-start"/>
                }
                <span className="max-sm:hidden">
                    {isShared ? "Shared" : "Share"}
                </span>
            </Button>

            <ShareListDialog
                {...props}
                open={open}
                onOpenChange={setOpen}
            />
        </>
    );
};
