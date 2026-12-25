import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useBulkHideActivityMutation = createMutationHook(
    rpc.activity.bulkHide,
    { invalidation: "active" },
);


export const useAddMonthlyActivityMutation = createMutationHook(
    rpc.activity.add,
    {
        invalidation: "active",
        successToastMessage: "Monthly activity added!",
    },
);


export const useUpdateMonthlyActivityMutation = createMutationHook(
    rpc.activity.update,
    {
        invalidation: "active",
        successToastMessage: "Monthly activity updated!",
    },
);


export const useRemoveMonthlyActivityMutation = createMutationHook(
    rpc.activity.remove,
    {
        invalidation: "active",
        successToastMessage: "Media removed from the month!",
    },
);
