import {useEffect, useRef, useState} from "react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatNumber} from "@/lib/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {ArrowLeft, Copy, Heart, Layers3, Pin} from "lucide-react";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {PrivacyIcon} from "@/lib/client/components/general/MainIcons";
import {getActiveMediaTypes} from "@/lib/utils/media/list-activation";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {postRecordCollectionView} from "@/lib/server/functions/collections";
import {CollectionView} from "@/lib/client/components/collections/CollectionView";
import {CollectionStats} from "@/lib/client/components/collections/CollectionStats";
import {useMutation, useQueryClient, useSuspenseQuery} from "@tanstack/react-query";
import {CollectionActions} from "@/lib/client/components/collections/CollectionActions";
import {collectionBrowseSearchSchema, collectionIdSchema} from "@/lib/schemas/collections.schema";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {SharedLinkIcon, ShareListDialog, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {useCopyCollectionMutation, useToggleCollectionLikeMutation} from "@/lib/client/react-query/query-mutations/collections.mutations";
import {
    collectionDetailsReadOptions,
    collectionDetailsReadQueryKey,
    collectionFilterOptionsQuery,
    collectionFilterOptionsQueryKey,
} from "@/lib/client/react-query/query-options";


export const Route = createFileRoute("/_main/_viewer/lists/collections/$collectionId")({
    validateSearch: collectionBrowseSearchSchema,
    loaderDeps: ({ search: { display: _display, fromCommunity: _fromCommunity, ...filters } }) => ({ filters }),
    params: parseRouteParams(collectionIdSchema),
    context: ({ params: { collectionId }, deps: { filters } }) => ({
        collectionDetailsQueryOptions: collectionDetailsReadOptions(collectionId, filters),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.collectionDetailsQueryOptions, staleTime: "static" });
    },
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.collection.title} - MyLists` }] : [],
    }),
    component: CollectionViewer,
});


function CollectionViewer() {
    const navigate = Route.useNavigate();
    const queryClient = useQueryClient();
    const { collectionId } = Route.useParams();
    const { isAnonymous, currentUser } = useAuth();
    const { fromCommunity, display, ...filters } = Route.useSearch();

    const [shareOpen, setShareOpen] = useState(false);
    const countedCollection = useRef<number | null>(null);
    const { mutate: recordView } = useMutation({ mutationFn: postRecordCollectionView, meta: { noErrorToast: true, invalidation: "none" } });

    useEffect(() => {
        if (countedCollection.current === collectionId) return;
        countedCollection.current = collectionId;
        recordView({ data: { collectionId } });
    }, [collectionId, recordView]);

    const copyMutation = useCopyCollectionMutation();
    const toggleLikeMutation = useToggleCollectionLikeMutation(collectionId);
    const { collectionDetailsQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(collectionDetailsQueryOptions).data;

    const { collection, items, isLiked, capabilities, page, pages, total } = apiData;
    const isOwner = currentUser?.id === collection.ownerId;
    const isShared = useIsTargetShared({ targetKind: "collection", collectionId: collection.id }, isOwner);
    const isGrid = display !== "table";
    const hasActions = capabilities.like || capabilities.copy;

    const handleEdited = async () => {
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: collectionDetailsReadQueryKey(collectionId) }),
            queryClient.invalidateQueries({ queryKey: collectionFilterOptionsQueryKey(collectionId) }),
        ]);
    };

    const handleCopyCollection = async () => {
        const result = await copyMutation.mutateAsync({ data: { collectionId } });
        await navigate({ to: "/lists/collections/$collectionId/edit", params: { collectionId: result.id } });
    };

    return (
        <CollectionView
            isGrid={isGrid}
            filters={filters}
            onEdited={handleEdited}
            collection={collection}
            isConnected={!isAnonymous}
            results={{ items, page, pages, total }}
            activeMediaTypes={getActiveMediaTypes(currentUser?.settings)}
            searchSource={{ type: "collection", collectionId, library: filters.library }}
            filterOptionsQuery={collectionFilterOptionsQuery(collectionId, filters.library)}
            onPageChange={nextPage => void navigate({ search: prev => ({ ...prev, page: nextPage }) })}
            onToggleGrid={() => void navigate({ replace: true, search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }) })}
            header={
                <PageHeader
                    asideIcon={Layers3}
                    asideLabel="In this collection"
                    asideValue={<>{formatNumber(collection.itemsCount)} media</>}
                    title={
                        <span className="flex items-center gap-2 wrap-anywhere">
                            {collection.profilePosition !== null && <Pin aria-hidden="true" className="size-5 shrink-0 fill-brand/20 text-brand"/>}
                            {isOwner && isShared && <SharedLinkIcon className="size-5"/>}
                            {collection.title}
                        </span>
                    }
                    eyebrow={fromCommunity ?
                        <Link
                            search={fromCommunity}
                            to="/collections/discover"
                            className="inline-flex items-center gap-2 rounded-sm text-brand outline-none transition-colors
                            hover:text-brand/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
                            focus-visible:ring-offset-background"
                        >
                            <ArrowLeft className="size-4"/> Community collections
                        </Link>
                        :
                        <ListsBackLink username={collection.ownerName}/>
                    }
                    description={
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                            Made by
                            <Link
                                to="/profile/$username"
                                params={{ username: collection.ownerName }}
                                className="inline-flex items-center gap-1.5 font-medium text-foreground transition-colors hover:text-brand"
                            >
                                {collection.ownerName}
                            </Link>
                        </span>
                    }
                />
            }
            trailing={
                <QuickActions mediaType={filters.mediaType} username={collection.ownerName}>
                    {(isOwner || capabilities.edit || capabilities.delete) &&
                        <CollectionActions
                            isShared={isShared}
                            collection={collection}
                            capabilities={capabilities}
                            fromCommunity={fromCommunity}
                            onShare={() => setShareOpen(true)}
                            onDeleted={() => {
                                if (fromCommunity) {
                                    void navigate({ to: "/collections/discover", search: fromCommunity });
                                }
                                else {
                                    void navigate({ to: "/lists/$username", params: { username: collection.ownerName } });
                                }
                            }}
                        />
                    }
                </QuickActions>
            }
            metaBadges={
                <>
                    <Badge variant="outline">
                        <PrivacyIcon className="size-4" type={collection.privacy}/>
                        {collection.privacy}
                    </Badge>
                    <span className="h-4 border-l max-sm:hidden" aria-hidden="true"/>
                    <CollectionStats collection={collection}/>
                </>
            }
            metaActions={hasActions &&
                <div className="flex h-6 items-center gap-3 border-l pl-4">
                    {capabilities.like &&
                        <LoadingButton
                            size="bare"
                            variant="ghost"
                            isLoading={toggleLikeMutation.isPending}
                            className="gap-1.5 text-xs text-muted-foreground"
                            onClick={() => toggleLikeMutation.mutate({ data: { collectionId } })}
                            icon={<Heart className={`size-3.5 ${isLiked ? "fill-favorite text-favorite" : "text-brand"}`}/>}
                        >
                            {isLiked ? "Liked" : "Like"}
                        </LoadingButton>
                    }
                    {capabilities.copy &&
                        <LoadingButton
                            size="bare"
                            variant="ghost"
                            onClick={handleCopyCollection}
                            isLoading={copyMutation.isPending}
                            icon={<Copy data-icon="inline-start"/>}
                            className="gap-1.5 text-xs text-muted-foreground"
                        >
                            Copy
                        </LoadingButton>
                    }
                </div>
            }
        >
            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={collection.title}
                    onOpenChange={setShareOpen}
                    collectionPrivacy={collection.privacy}
                    target={{ targetKind: "collection", collectionId: collection.id }}
                />
            }
        </CollectionView>
    );
}
