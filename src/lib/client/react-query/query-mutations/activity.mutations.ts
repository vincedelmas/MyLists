import {MutationMeta, useMutation} from "@tanstack/react-query";
import {
    postAddMonthlyActivity,
    postBulkHideActivity,
    postRemoveMonthlyActivity,
    postUpdateMonthlyActivity,
} from "@/lib/server/functions/user-monthly-activity";


export const useAddMonthlyActivityMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postAddMonthlyActivity,
        meta: {
            invalidation: "active",
            successToastMessage: "Monthly activity added!",
            ...meta,
        },
    });
};


export const useUpdateMonthlyActivityMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postUpdateMonthlyActivity,
        meta: {
            invalidation: "active",
            successToastMessage: "Monthly activity updated!",
            ...meta,
        },
    });
};


export const useRemoveMonthlyActivityMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postRemoveMonthlyActivity,
        meta: {
            invalidation: "active",
            successToastMessage: "Media removed from the month!",
            ...meta,
        },
    });
};


export const useBulkHideActivityMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postBulkHideActivity,
        meta: {
            invalidation: "active",
            ...meta,
        },
    });
};
