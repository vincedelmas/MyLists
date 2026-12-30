import {useId} from "react";
import {clientEnv} from "@/client/env";
import {cn} from "@/client/utils/classnames";
import {Link} from "@tanstack/react-router";
import {PrivacyType} from "@/shared/utils/enums";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/client/hooks/use-auth";
import {toast} from "@/client/components/ui/toast";
import {Badge} from "@/client/components/ui/badge";
import {Switch} from "@/client/components/ui/switch";
import {Spinner} from "@/client/components/ui/spinner";
import {PrivacyIcon} from "@/client/components/general/MainIcons";
import {Button, buttonVariants} from "@/client/components/ui/button";
import {Alert, AlertDescription} from "@/client/components/ui/alert";
import {DropdownMenuItem} from "@/client/components/ui/dropdown-menu";
import {LoadingButton} from "@/client/components/general/LoadingButton";
import {Copy, ExternalLink, Info, Link2, Share2, Trash2} from "lucide-react";
import {InlineErrorContainer} from "@/client/components/general/InlineErrorContainer";
import type {SharedLinkTarget, SharedLinkTargetKind} from "@/shared/schemas/shared-links.schema";
import {Field, FieldContent, FieldDescription, FieldLabel} from "@/client/components/ui/field";
import {InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput} from "@/client/components/ui/input-group";
import {orpc} from "@/client/rpc/client";
import type {OwnSharedLinkItem} from "@/client/rpc/types";
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/client/components/ui/dialog";
import {useEnableSharedLinkMutation, useRevokeSharedLinkMutation} from "@/client/rpc/mutations/shared-links.mutations";


const findMatchingSharedLink = (links: readonly OwnSharedLinkItem[] | undefined, target: SharedLinkTarget) => {
    return links?.find((link) => {
        if (link.targetKind !== target.targetKind) return false;
        if (target.targetKind === "tracking") return link.mediaType === target.mediaType;
        if (target.targetKind === "dynamic") return link.dynamicListId === target.dynamicListId;
        return link.collectionId === target.collectionId;
    });
};


export const buildShareUrl = (token: string) => new URL(`/share/${token}`, clientEnv.VITE_BASE_URL).href;


export const copyUrlToClipboard = async (url: string) => {
    try {
        await navigator.clipboard.writeText(url);
        toast.add({ title: "Link copied to clipboard.", type: "success" });
    }
    catch {
        toast.add({ title: "Select and copy the link manually.", type: "warning" });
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
    const links = useQuery(orpc.sharedLinks.getOwn.queryOptions({ enabled })).data;
    return Boolean(findMatchingSharedLink(links, target));
};


export const SharedLinkIcon = ({ className }: { className?: string }) => (
    <Link2 aria-label="Shared via link" className={cn("size-3.5 shrink-0 text-brand", className)}/>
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


const ACCOUNT_VISIBILITY: Record<PrivacyType, { label: string; description: string }> = {
    [PrivacyType.PUBLIC]: { label: "Public account", description: "Anyone can already view this list using its normal link." },
    [PrivacyType.RESTRICTED]: { label: "Restricted account", description: "Normally visible only to signed-in MyLists users." },
    [PrivacyType.PRIVATE]: { label: "Private account", description: "Normally visible only to your approved followers." },
};


const getVisibilitySummary = (targetKind: SharedLinkTargetKind, accountPrivacy: PrivacyType, collectionPrivacy?: PrivacyType) => {
    const isPublic = isSharedTargetPublic(targetKind, accountPrivacy, collectionPrivacy);

    if (targetKind !== "collection") {
        return { isPublic, privacy: accountPrivacy, ...ACCOUNT_VISIBILITY[accountPrivacy] };
    }

    if (collectionPrivacy === PrivacyType.PUBLIC) {
        return { isPublic, privacy: PrivacyType.PUBLIC, label: "Public collection", description: "Visible to everyone by direct link and in community discovery." };
    }

    if (collectionPrivacy === PrivacyType.PRIVATE) {
        return { isPublic, privacy: PrivacyType.PRIVATE, label: "Only Me", description: "Visible only to you on MyLists." };
    }

    return {
        isPublic,
        privacy: accountPrivacy,
        label: `Profile Only (${ACCOUNT_VISIBILITY[accountPrivacy].label})`,
        description: isPublic
            ? "Hidden from community discovery, but anyone can view it because your account is public."
            : ACCOUNT_VISIBILITY[accountPrivacy].description,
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
    const { currentUser } = useAuth();
    const linksQuery = useQuery(orpc.sharedLinks.getOwn.queryOptions({ enabled: open && Boolean(currentUser) }));
    const enableMutation = useEnableSharedLinkMutation();
    const revokeMutation = useRevokeSharedLinkMutation();

    if (!currentUser) return null;

    const activeLink = findMatchingSharedLink(linksQuery.data, target);
    const visibility = getVisibilitySummary(target.targetKind, currentUser.privacy, collectionPrivacy);
    const canonicalUrl = new URL(getCanonicalPath(target, currentUser.name), clientEnv.VITE_BASE_URL).href;
    const shareUrl = activeLink ? buildShareUrl(activeLink.token) : null;
    const isMutating = enableMutation.isPending || revokeMutation.isPending;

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
                                <CopyableUrlRow url={canonicalUrl}/>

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
                                                onClick={() => revokeMutation.mutate({ id: activeLink.id })}
                                            >
                                                Revoke secret link
                                            </LoadingButton>
                                        </AlertDescription>
                                    </Alert>
                                }
                            </div>
                            :
                            <div className="flex min-w-0 flex-col gap-4">
                                <Field
                                    orientation="horizontal"
                                    data-disabled={isMutating}
                                    className="min-w-0 justify-between gap-4 rounded-lg border bg-card p-3.5"
                                >
                                    <FieldContent className="min-w-0">
                                        <FieldLabel htmlFor={toggleId} className="cursor-pointer">
                                            Share via secret link
                                        </FieldLabel>
                                        <FieldDescription id={`${toggleId}-description`}>
                                            Anyone with this link can view this list in read-only mode, even without a MyLists account.
                                        </FieldDescription>
                                    </FieldContent>
                                    <Switch
                                        id={toggleId}
                                        className="shrink-0"
                                        disabled={isMutating}
                                        checked={Boolean(activeLink)}
                                        aria-describedby={`${toggleId}-description`}
                                        onCheckedChange={(checked) => {
                                            if (checked) enableMutation.mutate(target);
                                            else if (activeLink) revokeMutation.mutate({ id: activeLink.id });
                                        }}
                                    />
                                </Field>

                                {activeLink && shareUrl &&
                                    <div className="flex min-w-0 flex-col gap-3">
                                        <CopyableUrlRow isSecret url={shareUrl} openHref={shareUrl}/>

                                        <p className="text-xs leading-relaxed text-muted-foreground">
                                            {target.targetKind === "collection"
                                                ? "Visitors see the titles and collection notes in this collection. Updates automatically as you edit."
                                                : "Visitors see your statuses, ratings, progress, tags, and comments for titles in this list. Updates automatically."
                                            }
                                        </p>

                                        <div className="flex justify-end border-t pt-3">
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


function CopyableUrlRow({ url, isSecret = false, openHref }: { url: string; isSecret?: boolean; openHref?: string }) {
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
                    <InputGroupButton size="xs" variant="outline" onClick={() => void copyUrlToClipboard(url)}>
                        <Copy/>
                        <span>Copy</span>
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
