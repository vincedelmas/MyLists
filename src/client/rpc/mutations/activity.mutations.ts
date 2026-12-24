import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useBulkHideActivityMutation = createMutationHook(
    (input: Parameters<typeof rpc.activity.bulkHide>[0]) => rpc.activity.bulkHide(input),
    { invalidation: "active" },
);


export const useAddMonthlyActivityMutation = createMutationHook(
    (input: Parameters<typeof rpc.activity.add>[0]) => rpc.activity.add(input),
    {
        invalidation: "active",
        successToastMessage: "Monthly activity added!",
    },
);


export const useUpdateMonthlyActivityMutation = createMutationHook(
    (input: Parameters<typeof rpc.activity.update>[0]) => rpc.activity.update(input),
    {
        invalidation: "active",
        successToastMessage: "Monthly activity updated!",
    },
);


export const useRemoveMonthlyActivityMutation = createMutationHook(
    (input: Parameters<typeof rpc.activity.remove>[0]) => rpc.activity.remove(input),
    {
        invalidation: "active",
        successToastMessage: "Media removed from the month!",
    },
);
