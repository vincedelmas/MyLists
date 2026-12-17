import {useAuth} from "@/lib/client/hooks/use-auth";
import {createFileRoute} from "@tanstack/react-router";
import {ListsBackLink} from "@/lib/client/components/lists/ListsBackLink";
import {CollectionEditor} from "@/lib/client/components/collections/CollectionEditor";
import {useCreateCollectionMutation} from "@/lib/client/react-query/query-mutations/collections.mutations";


export const Route = createFileRoute("/_main/_private/lists/collections/create")({
    component: CollectionCreatePage,
    head: () => ({ meta: [{ title: "Create a collection - MyLists" }] }),
});


function CollectionCreatePage() {
    const navigate = Route.useNavigate();
    const { currentUser } = useAuth();
    const createMutation = useCreateCollectionMutation({ noErrorToast: true });

    return (
        <CollectionEditor
            title="Create a collection"
            submitLabel="Create collection"
            isSubmitting={createMutation.isPending}
            eyebrow={<ListsBackLink username={currentUser!.name}/>}
            description="Bring your favorites together, from a movie marathon to a universe spanning books, games and more."
            onCancel={() => void navigate({ to: "/lists/$username", params: { username: currentUser!.name } })}
            onSubmit={async payload => {
                const newCollection = await createMutation.mutateAsync({ data: payload });
                await navigate({ to: "/lists/collections/$collectionId", params: { collectionId: newCollection.id } });
            }}
        />
    );
}
