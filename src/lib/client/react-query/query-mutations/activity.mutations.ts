import {createMutationHook} from "@/lib/client/react-query/query-mutations/create-mutation-hook";
import {
    postAddMonthlyActivity,
    postBulkHideActivity,
    postRemoveMonthlyActivity,
    postUpdateMonthlyActivity,
} from "@/lib/server/functions/user-monthly-activity";


export const useAddMonthlyActivityMutation = createMutationHook(postAddMonthlyActivity, {
    invalidation: "active",
    successToastMessage: "Monthly activity added!",
});

export const useUpdateMonthlyActivityMutation = createMutationHook(postUpdateMonthlyActivity, {
    invalidation: "active",
    successToastMessage: "Monthly activity updated!",
});

export const useRemoveMonthlyActivityMutation = createMutationHook(postRemoveMonthlyActivity, {
    invalidation: "active",
    successToastMessage: "Media removed from the month!",
});

export const useBulkHideActivityMutation = createMutationHook(postBulkHideActivity, { invalidation: "active" });
