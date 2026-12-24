import {useSuspenseQuery} from "@tanstack/react-query";
import {createFileRoute} from "@tanstack/react-router";
import {parseIntParam} from "@/shared/schemas/common.schema";
import {validateDynamicListSearch} from "@/shared/schemas/dynamic-lists.schema";
import {DynamicListEditor} from "@/client/components/dynamic-lists/DynamicListEditor";
import {dynamicListEditorOptions} from "@/client/react-query/query-options/dynamic-lists.options";


export const Route = createFileRoute("/_main/_private/lists/dynamic/$listId/edit")({
    params: parseIntParam("listId"),
    validateSearch: validateDynamicListSearch,
    loader: ({ params: { listId }, context: { queryClient } }) => queryClient.query({ ...dynamicListEditorOptions(listId), staleTime: 0 }),
    component: DynamicListEditPage,
    head: ({ loaderData }) => ({
        meta: loaderData ? [{ title: `Edit ${loaderData.spec.title} - MyLists` }] : [],
    }),
});


function DynamicListEditPage() {
    const navigate = Route.useNavigate();
    const { listId } = Route.useParams();
    const search = Route.useSearch();
    const view = useSuspenseQuery(dynamicListEditorOptions(listId)).data;

    return <DynamicListEditor
        key={listId}
        listId={listId}
        initialSpec={view.spec}
        onCancel={() => void navigate({ to: "/lists/dynamic/$listId", params: { listId }, search })}
        onSaved={savedId => void navigate({ to: "/lists/dynamic/$listId", params: { listId: savedId } })}
    />;
}
