import {MutationKey, MutationMeta, QueryKey, useMutation, useQueryClient} from "@tanstack/react-query";


type CreateMutationHookOptions = MutationMeta & {
    mutationKey?: MutationKey;
    invalidateKeys?: readonly QueryKey[];
};


export const createMutationHook = <TData, TVariables = void>(
    fn: (variables: TVariables) => Promise<TData>,
    options?: CreateMutationHookOptions,
) => {
    const { mutationKey, invalidateKeys, ...defaultMeta } = options ?? {};
    const mutationFn = (variables: TVariables) => fn(variables);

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
