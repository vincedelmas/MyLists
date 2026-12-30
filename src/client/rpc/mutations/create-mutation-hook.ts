import {type MutationMeta, type UseMutationOptions, useMutation} from "@tanstack/react-query";


type MutationProcedure<TInput, TOutput, TError> = {
    mutationOptions: (options?: { meta?: MutationMeta }) => UseMutationOptions<TOutput, TError, TInput, unknown>;
};


export const createMutationHook = <TInput, TOutput, TError>(
    procedure: MutationProcedure<TInput, TOutput, TError>,
    defaultMeta?: MutationMeta,
) => {
    return function useConfiguredMutation(meta?: MutationMeta) {
        return useMutation(procedure.mutationOptions({
            meta: { ...defaultMeta, ...meta },
        }));
    };
};
