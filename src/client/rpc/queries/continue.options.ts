import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import type {ContinueSearch} from "@/shared/schemas/media-lists.schema";


export const continueOptions = (username: string, search: Omit<ContinueSearch, "display"> & { preview?: boolean } = {}) => queryOptions({
    queryKey: ["continue", username, search] as const,
    queryFn: () => rpc.lists.getContinue({ username, ...search }),
});


export type ContinueData = Awaited<ReturnType<typeof rpc.lists.getContinue>>;
export type ContinueItem = ContinueData["items"][number];
