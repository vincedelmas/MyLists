import {clientEnv} from "@/env/client";
import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import {PrivacyType} from "@/lib/utils/enums";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {toast} from "@/lib/client/components/ui/toast";
import {Badge} from "@/lib/client/components/ui/badge";
import {Switch} from "@/lib/client/components/ui/switch";
import {useEffect, useId, useRef, useState} from "react";
import {useConfirm} from "@/lib/client/hooks/use-confirm";
import {Spinner} from "@/lib/client/components/ui/spinner";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {Button, buttonVariants} from "@/lib/client/components/ui/button";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {DropdownMenuItem} from "@/lib/client/components/ui/dropdown-menu";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {InlineErrorContainer} from "@/lib/client/components/general/InlineErrorContainer";
import type {SharedLinkTarget, SharedLinkTargetKind} from "@/lib/schemas/shared-links.schema";
import {Check, Copy, ExternalLink, Info, Link2, RefreshCw, Share2, Trash2} from "lucide-react";
import {InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput} from "@/lib/client/components/ui/input-group";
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


export const isSharedTargetPublic = (targetKind: SharedLinkTargetKind, accountPrivacy: PrivacyType, collectionPrivacy?: PrivacyType | null) => {
    if (targetKind === "collection") {
        return collectionPrivacy === PrivacyType.PUBLIC
            || (collectionPrivacy === PrivacyType.RESTRICTED && accountPrivacy === PrivacyType.PUBLIC);
    }
    return accountPrivacy === PrivacyType.PUBLIC;
};


export const useIsTargetShared = (target: SharedLinkTarget, enabled: boolean) => {
    const links = useQuery({ ...ownSharedLinksOptions, enabled }).data;
    return Boolean(findMatchingSharedLink(links, target));
};


export const SharedLinkIcon = ({ className }: { className?: string }) => (
    <Link2
        aria-label="Shared via link"
        className={cn("size-3.5 shrink-0 text-brand", className)}
    />
);


export const ShareMenuItem = ({ isShared = false, onSelect }: { isShared?: boolean; onSelect: () => void }) => (
    <DropdownMenuItem onClick={onSelect}>
        {isShared ? <Link2 className="text-brand"/> : <Share2/>}
        <span>{isShared ? "Share (active)" : "Share"}</span>
    </DropdownMenuItem>
);


const getCanonicalPath = (target: SharedLinkTarget, username: string) => {
    if (target.targetKind === "tracking") return `/lists/tracking/${target.mediaType}/${username}`;
    if (target.targetKind === "dynamic") return `/lists/dynamic/${target.dynamicListId}`;
    return `/lists/collections/${target.collectionId}`;
};


const ACCOUNT_PRIVACY_DESCRIPTIONS: Record<PrivacyType, string> = {
    [PrivacyType.PRIVATE]: "Normally visible only to your approved followers.",
    [PrivacyType.RESTRICTED]: "Normally visible only to signed-in MyLists users.",
    [PrivacyType.PUBLIC]: "Anyone can already view this list using its normal link.",
};


const getVisibilitySummary = (targetKind: SharedLinkTargetKind, accountPrivacy: PrivacyType, collectionPrivacy?: PrivacyType) => {
    const isPublic = isSharedTargetPublic(targetKind, accountPrivacy, collectionPrivacy);

    if (targetKind === "collection") {
        if (collectionPrivacy === PrivacyType.PUBLIC) {
            return {
                isPublic,
                privacy: PrivacyType.PUBLIC,
                label: "Public collection",
                description: "Visible to everyone by direct link and in community discovery.",
            };
        }

        if (collectionPrivacy === PrivacyType.PRIVATE) {
            return {
                isPublic,
                privacy: PrivacyType.PRIVATE,
                label: "Only Me",
                description: "Visible only to you on MyLists.",
            };
        }

        const inheritedLabel = accountPrivacy === PrivacyType.PUBLIC
            ? "Profile Only (Public account)"
            : accountPrivacy === PrivacyType.RESTRICTED
                ? "Profile Only (Restricted)"
                : "Profile Only (Private)";

        return {
            isPublic,
            label: inheritedLabel,
            privacy: accountPrivacy,
            description: isPublic
                ? "Hidden from community discovery, but anyone can view it because your account is public."
                : ACCOUNT_PRIVACY_DESCRIPTIONS[accountPrivacy],
        };
    }

    const accountLabels: Record<PrivacyType, string> = {
        [PrivacyType.PUBLIC]: "Public account",
        [PrivacyType.PRIVATE]: "Private account",
        [PrivacyType.RESTRICTED]: "Restricted account",
    };

    return {
        isPublic,
        privacy: accountPrivacy,
        label: accountLabels[accountPrivacy],
        description: ACCOUNT_PRIVACY_DESCRIPTIONS[accountPrivacy],
    };
};


interface ShareListDialogProps {
    open: boolean;
    title: string;
    target: SharedLinkTarget;
    collectionPrivacy?: PrivacyType;
    onOpenChange: (open: boolean) => void;
}


export const ShareListDialog = ({ open, onOpenChange, target, title, collectionPrivacy }: ShareListDialogProps) => {
    const toggleId = useId();
    const confirm = useConfirm();
    const { currentUser } = useAuth();
    const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const enableMutation = useEnableSharedLinkMutation();
    const revokeMutation = useRevokeSharedLinkMutation();
    const regenerateMutation = useRegenerateSharedLinkMutation();
    const linksQuery = useQuery({ ...ownSharedLinksOptions, enabled: open && Boolean(currentUser) });

    useEffect(() => () => {
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    }, []);

    if (!currentUser) return null;

    const activeLink = findMatchingSharedLink(linksQuery.data, target);
    const visibility = getVisibilitySummary(target.targetKind, currentUser.privacy, collectionPrivacy);
    const canonicalUrl = new URL(getCanonicalPath(target, currentUser.name), clientEnv.VITE_BASE_URL).href;

    const shareUrl = activeLink ? buildShareUrl(activeLink.token) : null;
    const isMutating = enableMutation.isPending || revokeMutation.isPending || regenerateMutation.isPending;

    const handleCopy = async (url: string) => {
        if (!await copyUrlToClipboard(url)) return;
        setCopiedUrl(url);

        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopiedUrl(null), 2000);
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
                <DialogHeader className="min-w-0">
                    <DialogTitle className="flex min-w-0 items-center gap-2 pr-8">
                        <Share2 className="size-4 shrink-0 text-brand"/>
                        <span className="truncate">Share {title}</span>
                    </DialogTitle>
                    <div className="pt-0.5">
                        <Badge variant="outline">
                            <PrivacyIcon type={visibility.privacy} className="size-3.5"/>
                            {visibility.label}
                        </Badge>
                    </div>
                    <DialogDescription>
                        {visibility.description}
                    </DialogDescription>
                </DialogHeader>

                {linksQuery.isPending ?
                    <div className="flex items-center justify-center py-8 text-muted-foreground">
                        <Spinner/>
                    </div>
                    : linksQuery.isError ?
                        <InlineErrorContainer>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span>Could not load share link status.</span>
                                <Button size="xs" variant="outline" onClick={() => void linksQuery.refetch()}>
                                    Retry
                                </Button>
                            </div>
                        </InlineErrorContainer>
                        : visibility.isPublic ?
                            <div className="flex min-w-0 flex-col gap-4">
                                <CopyableUrlRow
                                    url={canonicalUrl}
                                    copied={copiedUrl === canonicalUrl}
                                    onCopy={() => void handleCopy(canonicalUrl)}
                                />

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
                            <div className="flex min-w-0 flex-col gap-4">
                                <div className="flex min-w-0 items-start justify-between gap-4 rounded-lg border bg-card p-3.5">
                                    <div className="min-w-0 space-y-1">
                                        <label htmlFor={toggleId} className="text-sm font-medium text-foreground">
                                            Share via secret link
                                        </label>
                                        <p className="text-xs text-muted-foreground">
                                            Anyone with this link can view this list in read-only mode, even without a MyLists account.
                                        </p>
                                    </div>
                                    <Switch
                                        id={toggleId}
                                        className="shrink-0"
                                        disabled={isMutating}
                                        checked={Boolean(activeLink)}
                                        aria-label="Enable secret share link"
                                        onCheckedChange={handleToggleSecretLink}
                                    />
                                </div>

                                {activeLink && shareUrl &&
                                    <div className="flex min-w-0 flex-col gap-3">
                                        <CopyableUrlRow
                                            isSecret
                                            url={shareUrl}
                                            openHref={shareUrl}
                                            copied={copiedUrl === shareUrl}
                                            onCopy={() => void handleCopy(shareUrl)}
                                        />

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
                                                className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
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


interface CopyableUrlRowProps {
    url: string;
    copied: boolean;
    openHref?: string;
    onCopy: () => void;
    isSecret?: boolean;
}


function CopyableUrlRow({ url, copied, onCopy, isSecret = false, openHref }: CopyableUrlRowProps) {
    return (
        <div className="flex min-w-0 items-center gap-2">
            <InputGroup className="h-9 min-w-0 flex-1 bg-muted/40">
                {isSecret &&
                    <InputGroupAddon align="inline-start">
                        <Link2 className="size-3.5 text-brand" aria-hidden="true"/>
                    </InputGroupAddon>
                }
                <InputGroupInput
                    readOnly
                    value={url}
                    aria-label="Share link URL"
                    className="font-mono text-xs"
                    onFocus={(ev) => ev.currentTarget.select()}
                />
                <InputGroupAddon align="inline-end">
                    <InputGroupButton size="xs" variant="outline" onClick={onCopy}>
                        {copied ? <Check/> : <Copy/>}
                        <span>{copied ? "Copied" : "Copy"}</span>
                    </InputGroupButton>
                </InputGroupAddon>
            </InputGroup>
            {openHref &&
                <a
                    href={openHref}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open shared link in a new tab"
                    className={buttonVariants({ variant: "outline", size: "icon-lg" })}
                >
                    <ExternalLink/>
                </a>
            }
        </div>
    );
}
