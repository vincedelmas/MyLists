import {ArrowLeft} from "lucide-react";
import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute, Link, useRouter} from "@tanstack/react-router";
import {collectionDetailsEditOptions} from "@/lib/client/react-query/query-options";
import {CollectionEditor} from "@/lib/client/components/collections/CollectionEditor";
import {collectionIdSchema, collectionNavigationSchema} from "@/lib/schemas/collections.schema";
import {parseRouteParams} from "@/lib/schemas/common.schema";
import {useUpdateCollectionMutation} from "@/lib/client/react-query/query-mutations/collections.mutations";


export const Route = createFileRoute("/_main/_private/lists/collections/$collectionId/edit")({
    validateSearch: collectionNavigationSchema,
    params: parseRouteParams(collectionIdSchema),
    context: ({ params: { collectionId } }) => ({
        collectionDetailsQueryOptions: collectionDetailsEditOptions(collectionId),
    }),
    loader: ({ context }) => {
        return context.queryClient.query({ ...context.collectionDetailsQueryOptions, staleTime: 0 });
    },
    component: CollectionEditPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `Edit ${loaderData.collection.title} - MyLists` }] : [],
    }),
});


function CollectionEditPage() {
    const router = useRouter();
    const navigate = Route.useNavigate();
    const { collectionId } = Route.useParams();
    const { fromCommunity } = Route.useSearch();
    const { collectionDetailsQueryOptions } = Route.useRouteContext();
    const apiData = useSuspenseQuery(collectionDetailsQueryOptions).data;
    const updateMutation = useUpdateCollectionMutation({ noErrorToast: true });

    return (
        <CollectionEditor
            key={collectionId}
            submitLabel="Save changes"
            title={`Edit ${apiData.collection.title}`}
            description="Change the name, visibility, order or notes for this collection."
            onSubmit={payload => updateMutation.mutateAsync({ data: { collectionId, ...payload } })}
            onAfterSubmit={() => router.invalidate()}
            onCancel={() => void navigate({
                params: { collectionId },
                search: { fromCommunity },
                to: "/lists/collections/$collectionId",
            })}
            initialValues={{
                items: apiData.items,
                title: apiData.collection.title,
                ordered: apiData.collection.ordered,
                privacy: apiData.collection.privacy,
                description: apiData.collection.description ?? "",
            }}
            eyebrow={
                <Link
                    params={{ collectionId }}
                    search={{ fromCommunity }}
                    to="/lists/collections/$collectionId"
                    className="inline-flex items-center gap-2 rounded-sm text-brand outline-none transition-colors
                    hover:text-brand/80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
                    focus-visible:ring-offset-background"
                >
                    <ArrowLeft className="size-4" aria-hidden="true"/>
                    View collection
                </Link>
            }
        />
    );
}
