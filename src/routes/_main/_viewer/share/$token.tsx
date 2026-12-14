import {Layers3, Link2} from "lucide-react";
import {capitalize} from "@/lib/utils/formatting/text";
import {createFileRoute} from "@tanstack/react-router";
import {createMiddleware} from "@tanstack/react-start";
import {useSuspenseQuery} from "@tanstack/react-query";
import {formatNumber} from "@/lib/utils/formatting/number";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {PageHeader} from "@/lib/client/components/general/PageHeader";
import {TrackingListView} from "@/lib/client/components/lists/TrackingListView";
import {CollectionView} from "@/lib/client/components/collections/CollectionView";
import {DynamicListView} from "@/lib/client/components/dynamic-lists/DynamicListView";
import {SHARED_LINK_RESPONSE_HEADERS, sharedLinkTokenParamSchema, sharedListSearchSchema} from "@/lib/schemas/shared-links.schema";
import {sharedListFiltersOptions, sharedListOptions, type SharedListData} from "@/lib/client/react-query/query-options/shared-links.options";


const sharedLinkHeadersMiddleware = createMiddleware({ type: "request" }).server(async ({ next }) => {
    const result = await next();
    for (const [header, value] of Object.entries(SHARED_LINK_RESPONSE_HEADERS)) {
        result.response.headers.set(header, value);
    }
    return result;
});


const getSharedPageTitle = (data: SharedListData | undefined) => {
    if (!data) return "Shared list";
    if (data.kind === "tracking") return `${data.owner.username}'s ${capitalize(data.mediaType)}`;
    if (data.kind === "dynamic") return data.view.spec.title;
    return data.collection.title;
};


export const Route = createFileRoute("/_main/_viewer/share/$token")({
    server: { middleware: [sharedLinkHeadersMiddleware] },
    params: parseRouteParams(sharedLinkTokenParamSchema),
    validateSearch: sharedListSearchSchema,
    loaderDeps: ({ search: { display: _display, ...filters } }) => ({ filters }),
    context: ({ params: { token }, deps: { filters } }) => ({
        sharedListQueryOptions: sharedListOptions(token, filters),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.sharedListQueryOptions, staleTime: "static" });
    },
    head: ({ loaderData }) => ({
        meta: [
            { name: "robots", content: "noindex, nofollow" },
            { name: "referrer", content: "no-referrer" },
            { title: `${getSharedPageTitle(loaderData)} - MyLists` },
        ],
    }),
    component: SharedListPage,
});


function SharedListPage() {
    const navigate = Route.useNavigate();
    const { token } = Route.useParams();
    const { display, ...filters } = Route.useSearch();
    const { sharedListQueryOptions } = Route.useRouteContext();
    const data = useSuspenseQuery(sharedListQueryOptions).data;

    const searchSource = { type: "shared" as const, token };
    const filterOptionsQuery = sharedListFiltersOptions(token);

    const toggleDisplay = (currentlyGrid: boolean) => {
        void navigate({ replace: true, search: prev => ({ ...prev, display: currentlyGrid ? "table" : "grid" }) });
    };

    const handlePageChange = (page: number) => {
        void navigate({ search: prev => ({ ...prev, page }) });
    };

    if (data.kind === "tracking") {
        const isGrid = display !== "table";
        const { mediaType: _ignoredMediaType, sorting, ...trackingFilters } = filters;

        return (
            <TrackingListView
                isGrid={isGrid}
                isCurrent={false}
                isConnected={false}
                allowHideCommon={false}
                results={data.results}
                mediaType={data.mediaType}
                searchSource={searchSource}
                filterOptionsQuery={filterOptionsQuery}
                onToggleGrid={() => toggleDisplay(isGrid)}
                filters={{ ...trackingFilters, sorting: sorting === "default" ? undefined : sorting }}
                header={
                    <PageHeader
                        eyebrowIcon={Link2}
                        asideIcon={Layers3}
                        asideLabel="In this list"
                        eyebrow={`Shared list · by ${data.owner.username}`}
                        title={`${data.owner.username}'s ${capitalize(data.mediaType)}`}
                        asideValue={<>{formatNumber(data.results.pagination.totalItems)} media</>}
                        description={`Read-only shared view of ${data.owner.username}'s ${data.mediaType} list, including ratings and progress.`}
                    />
                }
            />
        );
    }

    if (data.kind === "dynamic") {
        const isGrid = display ? display === "grid" : data.view.spec.display === "grid";
        const { page = 1, ...dynamicFilters } = filters;

        return (
            <DynamicListView
                page={page}
                isGrid={isGrid}
                isOwner={false}
                view={data.view}
                results={data.results}
                allowHideCommon={false}
                filters={dynamicFilters}
                searchSource={searchSource}
                onPageChange={handlePageChange}
                filterOptionsQuery={filterOptionsQuery}
                activeMediaTypes={data.activeMediaTypes}
                onToggleGrid={() => toggleDisplay(isGrid)}
                emptyDescription="No titles currently match these rules."
                header={
                    <PageHeader
                        asideIcon={Layers3}
                        eyebrowIcon={Link2}
                        asideLabel="Dynamic list"
                        title={data.view.spec.title}
                        asideValue={<>{formatNumber(data.results.total)} media</>}
                        eyebrow={`Shared dynamic list · by ${data.owner.username}`}
                        description={`Read-only shared view of ${data.owner.username}'s dynamic list. Updates automatically as their tracking changes.`}
                    />
                }
            />
        );
    }

    const isGrid = display !== "table";

    return (
        <CollectionView
            isGrid={isGrid}
            filters={filters}
            isConnected={false}
            results={data.results}
            searchSource={searchSource}
            collection={data.collection}
            onPageChange={handlePageChange}
            filterOptionsQuery={filterOptionsQuery}
            onToggleGrid={() => toggleDisplay(isGrid)}
            header={
                <PageHeader
                    asideIcon={Layers3}
                    eyebrowIcon={Link2}
                    title={data.collection.title}
                    asideLabel="In this collection"
                    eyebrow={`Shared collection · by ${data.owner.username}`}
                    asideValue={<>{formatNumber(data.collection.itemsCount)} media</>}
                    description={`Read-only shared view of ${data.owner.username}'s collection.`}
                />
            }
        />
    );
}
