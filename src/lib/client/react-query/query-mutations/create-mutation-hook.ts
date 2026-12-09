import {type MutationFunction, type MutationKey, type MutationMeta, type QueryKey, useMutation, useQueryClient} from "@tanstack/react-query";


type CreateMutationHookOptions = MutationMeta & {
    mutationKey?: MutationKey;
    invalidateKeys?: readonly QueryKey[];
};


export const createMutationHook = <TData, TVariables>(
    mutationFn: MutationFunction<TData, TVariables>,
    options?: CreateMutationHookOptions,
) => {
    const { mutationKey, invalidateKeys, ...defaultMeta } = options ?? {};

    if (!invalidateKeys?.length) {
        return function useConfiguredMutation(meta?: MutationMeta) {
            return useMutation({
                mutationFn,
                mutationKey,
                meta: { ...defaultMeta, ...meta },
            });
        };
    }

    return function useConfiguredMutation(meta?: MutationMeta) {
        const queryClient = useQueryClient();

        return useMutation({
            mutationFn,
            mutationKey,
            meta: { ...defaultMeta, ...meta },
            onSuccess: () => Promise.all(
                invalidateKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
            ),
        });
    };
};
