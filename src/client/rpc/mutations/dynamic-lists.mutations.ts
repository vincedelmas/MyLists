import {useMutation} from "@tanstack/react-query";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useSaveDynamicListMutation = (listId?: number) => {
    return useMutation({
        mutationFn: (spec: DynamicListSpec) => listId === undefined
            ? rpc.dynamicLists.create(spec)
            : rpc.dynamicLists.update({ id: listId, spec }),
        meta: { successToastMessage: listId === undefined ? "Dynamic list created!" : "Dynamic list updated!" },
    });
};


export const useDeleteDynamicListMutation = createMutationHook(
    (listId: number) => rpc.dynamicLists.delete({ id: listId }),
    {
        successToastMessage: "Dynamic list deleted.",
        invalidateKeys: [["profile-pins"], ["dynamic-lists", "user"]],
    },
);
