import {orpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


export const useBulkHideActivityMutation = createMutationHook(orpc.activity.bulkHide, { invalidation: "active" });


export const useAddMonthlyActivityMutation = createMutationHook(orpc.activity.add, {
    invalidation: "active",
    successToastMessage: "Monthly activity added!",
});


export const useUpdateMonthlyActivityMutation = createMutationHook(orpc.activity.update, {
    invalidation: "active",
    successToastMessage: "Monthly activity updated!",
});


export const useRemoveMonthlyActivityMutation = createMutationHook(orpc.activity.remove, {
    invalidation: "active",
    successToastMessage: "Media removed from the month!",
});
