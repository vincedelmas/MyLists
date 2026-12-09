import {useMutation} from "@tanstack/react-query";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {postCreateDynamicList, postDeleteDynamicList, postUpdateDynamicList} from "@/lib/server/functions/dynamic-lists";


export const useSaveDynamicListMutation = (listId?: number) => {
    return useMutation({
        mutationFn: (spec: DynamicListSpec) => listId === undefined
            ? postCreateDynamicList({ data: spec })
            : postUpdateDynamicList({ data: { id: listId, spec } }),
        meta: { successToastMessage: listId === undefined ? "Dynamic list created!" : "Dynamic list updated!" },
    });
};


export const useDeleteDynamicListMutation = createMutationHook(
    (listId: number) => postDeleteDynamicList({ data: { id: listId } }),
    {
        successToastMessage: "Dynamic list deleted.",
        invalidateKeys: [["profile-pins"], ["dynamic-lists", "user"]],
    },
);
