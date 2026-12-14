import {useState} from "react";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {Layers3, PencilLine, Pin} from "lucide-react";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/lib/utils/formatting/number";
import {createFileRoute, Link} from "@tanstack/react-router";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {buttonVariants} from "@/lib/client/components/ui/button";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {QuickActions} from "@/lib/client/components/general/QuickActions";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {DynamicListView} from "@/lib/client/components/dynamic-lists/DynamicListView";
import {DynamicListActions} from "@/lib/client/components/dynamic-lists/DynamicListActions";
import {dynamicListIdParamSchema, dynamicListSearchSchema} from "@/lib/schemas/dynamic-lists.schema";
import {SharedLinkIcon, ShareListDialog, useIsTargetShared} from "@/lib/client/components/lists/ShareListDialog";
import {dynamicListFilterOptionsQuery, dynamicListOptions} from "@/lib/client/react-query/query-options/dynamic-lists.options";


export const Route = createFileRoute("/_main/_viewer/lists/dynamic/$listId")({
    params: parseRouteParams(dynamicListIdParamSchema),
    validateSearch: dynamicListSearchSchema,
    loaderDeps: ({ search: { page, view: _display, ...filters } }) => ({ page, filters }),
    loader: ({ params: { listId }, deps: { page, filters }, context: { queryClient } }) => {
        return queryClient.query({ ...dynamicListOptions(listId, page, filters), staleTime: "static" });
    },
    component: DynamicListPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `${loaderData.view.spec.title} - MyLists` }] : [],
    }),
});


function DynamicListPage() {
    const { currentUser } = useAuth();
    const navigate = Route.useNavigate();
    const { listId } = Route.useParams();
    const [shareOpen, setShareOpen] = useState(false);
    const { page, view: displayOverride, ...filters } = Route.useSearch();

    const { view, results, isOwner, owner, activeMediaTypes } = useSuspenseQuery(dynamicListOptions(listId, page, filters)).data;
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
            filterOptionsQuery={dynamicListFilterOptionsQuery(listId)}
            emptyDescription="Titles appear automatically when they match this list's rules."
            onPageChange={nextPage => void navigate({ search: prev => ({ ...prev, page: nextPage }) })}
            onToggleGrid={() => void navigate({ search: prev => ({ ...prev, view: isGrid ? "table" : "grid" }), replace: true })}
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
                            search={{ page, view: displayOverride, ...filters }}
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
                    search={{ page, view: displayOverride, ...filters }}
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
