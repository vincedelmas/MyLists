import {Activity} from "lucide-react";
import {createFileRoute} from "@tanstack/react-router";
import {useSuspenseQuery} from "@tanstack/react-query";
import {PageHeader} from "@/client/components/general/PageHeader";
import {Pagination} from "@/client/components/general/Pagination";
import {EmptyState} from "@/client/components/general/EmptyState";
import {SearchInput} from "@/client/components/general/SearchInput";
import {useSearchNavigate} from "@/client/hooks/use-search-navigate";
import {orpc} from "@/client/rpc/client";
import {mediaTypeMediaIdSchema, parseRouteParams, simpleSearchSchema} from "@/shared/schemas/common.schema";
import {CommunityActivityList, CommunityActivityStats} from "@/client/components/media/base/MediaCommunityActivity";


export const Route = createFileRoute("/_main/_viewer/details/$mediaType/$mediaId/community")({
    params: parseRouteParams(mediaTypeMediaIdSchema),
    validateSearch: simpleSearchSchema,
    loaderDeps: ({ search }) => ({ search }),
    context: ({ params: { mediaType, mediaId }, deps: { search } }) => ({
        communityActivityQueryOptions: orpc.media.getCommunityActivity.queryOptions({
            input: { mediaId, mediaType, search: { ...search, page: search.page ?? 1, perPage: 24 } },
        }),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.communityActivityQueryOptions, staleTime: "static" });
    },
    component: MediaCommunityActivityPage,
    head: () => ({ meta: [{ title: "Community Activity - MyLists" }] }),
});


function MediaCommunityActivityPage() {
    const filters = Route.useSearch();
    const { mediaType } = Route.useParams();
    const { communityActivityQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(communityActivityQueryOptions).data;
    const { localSearch, handleInputChange, updateFilters } = useSearchNavigate(filters);

    return (
        <div className="flex flex-col mx-auto mb-8 pt-6">
            <PageHeader
                eyebrowIcon={Activity}
                eyebrow="Media community"
                title="Community Activity"
                description={`${apiData.total} users for this media`}
            />
            <SearchInput
                value={localSearch}
                className="mt-4 w-full"
                onChange={handleInputChange}
                placeholder="Search users..."
                aria-label="Search community activity users"
            />
            <div className="mt-4">
                {apiData.total === 0 ?
                    <EmptyState
                        iconSize={40}
                        icon={Activity}
                        className="py-20"
                        message={filters.search
                            ? `No users found for “${filters.search}”.`
                            : "No visible community activity found for this media."
                        }
                    />
                    :
                    <div className="space-y-4">
                        <CommunityActivityStats
                            stats={apiData.stats}
                            mediaType={mediaType}
                        />
                        <CommunityActivityList
                            variant="viewAll"
                            items={apiData.items}
                            mediaType={mediaType}
                        />
                        <Pagination
                            totalPages={apiData.pages}
                            currentPage={filters.page ?? 1}
                            onChangePage={(page) => updateFilters({ page })}
                        />
                    </div>
                }
            </div>
        </div>
    );
}
