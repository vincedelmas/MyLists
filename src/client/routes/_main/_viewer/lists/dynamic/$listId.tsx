import {useState} from "react";
import {useAuth} from "@/client/hooks/use-auth";
import {Layers3, PencilLine, Pin} from "lucide-react";
import {useSuspenseQuery} from "@tanstack/react-query";
import {parseIntParam} from "@/shared/schemas/common.schema";
import {formatNumber} from "@/shared/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {buttonVariants} from "@/client/components/ui/button";
import {PageHeader} from "@/client/components/general/PageHeader";
import {QuickActions} from "@/client/components/general/QuickActions";
import {ListsBackLink} from "@/client/components/lists/ListsBackLink";
import {validateDynamicListSearch} from "@/shared/schemas/dynamic-lists.schema";
import {DynamicListView} from "@/client/components/dynamic-lists/DynamicListView";
import {DynamicListActions} from "@/client/components/dynamic-lists/DynamicListActions";
import {orpc} from "@/client/rpc/client";
import {SharedLinkIcon, ShareListDialog, useIsTargetShared} from "@/client/components/lists/ShareListDialog";


export const Route = createFileRoute("/_main/_viewer/lists/dynamic/$listId")({
    params: parseIntParam("listId"),
    validateSearch: validateDynamicListSearch,
    loaderDeps: ({ search: { page = 1, display: _display, ...filters } }) => ({ page, filters }),
    loader: ({ params: { listId }, deps: { page, filters }, context: { queryClient } }) => {
        return queryClient.query({ ...orpc.dynamicLists.get.queryOptions({ input: { id: listId, page, filters } }), staleTime: "static" });
    },
    component: DynamicListPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.view.spec.title} - MyLists` }] : [],
    }),
});


function DynamicListPage() {
    const search = Route.useSearch();
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { listId } = Route.useParams();
    const [shareOpen, setShareOpen] = useState(false);
    const { page = 1, display: displayOverride, ...filters } = search;

    const { view, results, isOwner, owner, activeMediaTypes } = useSuspenseQuery(
        orpc.dynamicLists.get.queryOptions({ input: { id: listId, page, filters } }),
    ).data;
    const isShared = useIsTargetShared({ targetKind: "dynamic", dynamicListId: view.id }, isOwner);
    const isGrid = displayOverride ? displayOverride === "grid" : view.spec.display === "grid";

    return (
        <DynamicListView
            page={page}
            view={view}
            isGrid={isGrid}
            isOwner={isOwner}
            results={results}
            filters={filters}
            activeMediaTypes={activeMediaTypes}
            allowHideCommon={!isOwner && !!currentUser}
            searchSource={{ type: "dynamicList", listId }}
            filterOptionsQuery={orpc.dynamicLists.getFilters.queryOptions({ input: { id: listId } })}
            emptyDescription="Titles appear automatically when they match this list's rules."
            onPageChange={nextPage => void navigate({ search: prev => ({ ...prev, page: nextPage }) })}
            onToggleGrid={() => void navigate({ search: prev => ({ ...prev, display: isGrid ? "table" : "grid" }), replace: true })}
            header={
                <PageHeader
                    asideIcon={Layers3}
                    asideLabel="Dynamic list"
                    eyebrow={<ListsBackLink username={owner.username}/>}
                    asideValue={<>{formatNumber(results.total)} media</>}
                    description="Media you track that match these rules. Results update as your tracking changes."
                    title={
                        <span className="flex items-center gap-2 wrap-anywhere">
                            {view.profilePosition !== null && <Pin className="size-5 shrink-0 fill-brand/20 text-brand" aria-hidden="true"/>}
                            {isOwner && isShared && <SharedLinkIcon className="size-5"/>}
                            {view.spec.title}
                        </span>
                    }
                />
            }
            trailing={
                <QuickActions username={owner.username} mediaType={filters.mediaType}>
                    {isOwner &&
                        <DynamicListActions
                            view={view}
                            isShared={isShared}
                            onShare={() => setShareOpen(true)}
                            search={search}
                            onDeleted={() => void navigate({ to: "/lists/$username", params: { username: owner.username } })}
                        />
                    }
                </QuickActions>
            }
            emptyAction={isOwner ?
                <Link
                    params={{ listId }}
                    to="/lists/dynamic/$listId/edit"
                    className={buttonVariants({ variant: "outline" })}
                    search={search}
                >
                    <PencilLine data-icon="inline-start"/>
                    Adjust rules
                </Link>
                : undefined
            }
        >
            {isOwner &&
                <ShareListDialog
                    open={shareOpen}
                    title={view.spec.title}
                    onOpenChange={setShareOpen}
                    target={{ targetKind: "dynamic", dynamicListId: view.id }}
                />
            }
        </DynamicListView>
    );
}
