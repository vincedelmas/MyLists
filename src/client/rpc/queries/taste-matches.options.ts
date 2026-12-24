import type {TasteMatchesSearch} from "@/shared/schemas/social.schema";
import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export const tasteMatchesOptions = (search: TasteMatchesSearch) => queryOptions({
    queryKey: ["tasteMatches", search] as const,
    queryFn: () => rpc.social.getTasteMatches(search),
    staleTime: 5 * 60 * 1000,
});
