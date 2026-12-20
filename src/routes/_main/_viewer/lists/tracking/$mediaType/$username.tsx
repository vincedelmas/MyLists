import {Tag} from "lucide-react";
import {useEffect, useState} from "react";
import {isMediaType} from "@/lib/schemas/common.schema";
import {getThemeColor} from "@/lib/client/theme";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {useSuspenseQuery} from "@tanstack/react-query";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {calculateMediaLevel} from "@/lib/utils/media/level";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {TagsDialog} from "@/lib/client/components/media/base/TagsDialog";
import {validateMediaListSearch} from "@/lib/schemas/media-lists.schema";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {TrackingListView} from "@/lib/client/components/lists/TrackingListView";
import {DropdownMenuGroup, DropdownMenuItem} from "@/lib/client/components/ui/dropdown-menu";
import {listFiltersOptions, mediaListOptions, userListHeaderOption} from "@/lib/client/react-query/query-options";
import {SharedLinkIcon, ShareListDialog, ShareMenuItem, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";


export const Route = createFileRoute("/_main/_viewer/lists/tracking/$mediaType/$username")({
    params: {
        parse: (params: Record<string, string>) => (
            isMediaType(params.mediaType) && params.username?.length > 0
                ? { mediaType: params.mediaType, username: params.username }
                : false as const
        ),
    },
    validateSearch: validateMediaListSearch,
    loaderDeps: ({ search: { display: _display, ...search } }) => ({ search }),
    context: ({ params: { mediaType, username }, deps: { search } }) => ({
        mediaListQueryOptions: mediaListOptions(mediaType, username, search),
        userListHeaderQueryOptions: userListHeaderOption(mediaType, username),
    }),
    loader: async ({ context }) => {
        const [, mediaList] = await Promise.all([
            context.queryClient.query({ ...context.userListHeaderQueryOptions, staleTime: "static" }),
            context.queryClient.query({ ...context.mediaListQueryOptions, staleTime: "static" }),
        ]);

        return mediaList;
    },
    component: TrackingListPage,
    head: ({ params: { username, mediaType } }) => ({
        meta: [{ title: `${username} ${capitalize(mediaType)} - MyLists` }],
    }),
});


function TrackingListPage() {
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { display, ...filters } = Route.useSearch();
    const { username, mediaType } = Route.useParams();

    const [shareOpen, setShareOpen] = useState(false);
    const [manageTagsOpen, setManageTagsOpen] = useState(false);
    const { mediaListQueryOptions, userListHeaderQueryOptions } = Route.useRouteContext();

    const { timeSpent } = useSuspenseQuery(userListHeaderQueryOptions).data;
    const { userData, ...apiData } = useSuspenseQuery(mediaListQueryOptions).data;

    const isCurrent = currentUser?.id === userData.id;
    const isShared = useIsTargetShared({ targetKind: "tracking", mediaType }, isCurrent);

    const lastPage = Math.max(1, apiData.results.pagination.totalPages);
    const isGrid = display ? display === "grid" : (currentUser?.gridListView ?? true);

    useEffect(() => {
        if ((filters.page ?? 1) > lastPage) {
            void navigate({ search: prev => ({ ...prev, page: lastPage }), replace: true, resetScroll: false });
        }
    }, [filters.page, lastPage, navigate]);

    return (
        <TrackingListView
            isGrid={isGrid}
            filters={filters}
            isCurrent={isCurrent}
            mediaType={mediaType}
            results={apiData.results}
            isConnected={!!currentUser}
            allowHideCommon={!isCurrent && !!currentUser}
            searchSource={{ type: "tracking", username }}
            filterOptionsQuery={listFiltersOptions(mediaType, username)}
            onToggleGrid={() => void navigate({ search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }), replace: true })}
            header={
                <PageHeader
                    eyebrow={<ListsBackLink username={username}/>}
                    asideLabel={`${capitalize(mediaType)} level`}
                    title={
                        <span className="flex items-center gap-2">
                            {isCurrent && isShared && <SharedLinkIcon className="size-5"/>}
                            {isCurrent ? `Your ${capitalize(mediaType)}` : `${username}'s ${capitalize(mediaType)}`}
                        </span>
                    }
                    asideValue={
                        <span className="font-bold" style={{ color: getThemeColor(mediaType) }}>
                            {Math.floor(calculateMediaLevel(timeSpent))}
                        </span>
                    }
                    description={isCurrent
                        ? "Everything you track here, with your ratings and progress."
                        : `Everything ${username} tracks here, with their ratings and progress.`
                    }
                />
            }
            trailing={
                <QuickActions username={username} mediaType={mediaType}>
                    {isCurrent &&
                        <DropdownMenuGroup>
                            <ShareMenuItem isShared={isShared} onSelect={() => setShareOpen(true)}/>
                            <DropdownMenuItem onClick={() => setManageTagsOpen(true)}>
                                <Tag/>
                                Manage tags
                            </DropdownMenuItem>
                        </DropdownMenuGroup>
                    }
                </QuickActions>
            }
        >
            {isCurrent &&
                <>
                    <ShareListDialog
                        open={shareOpen}
                        onOpenChange={setShareOpen}
                        title={`${capitalize(mediaType)} list`}
                        target={{ targetKind: "tracking", mediaType }}
                    />
                    <TagsDialog
                        mediaType={mediaType}
                        open={manageTagsOpen}
                        onOpenChange={setManageTagsOpen}
                    />
                </>
            }
        </TrackingListView>
    );
}
