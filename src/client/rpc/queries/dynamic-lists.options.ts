import {queryOptions} from "@tanstack/react-query";
import type {DynamicListRuntimeFilters, DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import {rpc} from "@/client/rpc/client";


export type DynamicListRecord = Awaited<ReturnType<typeof rpc.dynamicLists.getAll>>[number];
export type DynamicListSummary = Awaited<ReturnType<typeof rpc.dynamicLists.previewSummary>>;


export const dynamicListOptions = (listId: number, page = 1, filters: DynamicListRuntimeFilters = {}) => queryOptions({
    queryKey: ["dynamic-lists", "details", listId, page, filters],
    queryFn: () => rpc.dynamicLists.get({ id: listId, page, filters }),
});


export const dynamicListFilterOptionsQuery = (listId: number) => queryOptions({
    queryKey: ["dynamic-lists", "filters", listId] as const,
    queryFn: () => rpc.dynamicLists.getFilters({ id: listId }),
});


export const dynamicListEditorOptions = (listId: number) => queryOptions({
    queryKey: ["dynamic-lists", "editor", listId],
    queryFn: () => rpc.dynamicLists.getEditor({ id: listId }),
});


export const dynamicListEditorFiltersOptions = (mediaTypes: DynamicListSpec["mediaTypes"]) => queryOptions({
    queryKey: ["dynamic-lists", "editor-filters", mediaTypes],
    queryFn: () => rpc.dynamicLists.getEditorFilters({ mediaTypes }),
});


export const dynamicListSummaryOptions = (spec: DynamicListSpec) => queryOptions({
    queryKey: ["dynamic-lists", "summary", spec],
    queryFn: () => rpc.dynamicLists.previewSummary(spec),
});
