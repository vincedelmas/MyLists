import type {
    AdminBookCurationSearch,
    AdminImportsSearch,
    AdminListsSearch,
    AdminStatsRange,
    SearchType,
} from "@/shared/schemas/admin.schema";
import type {SimpleSearch} from "@/shared/schemas/common.schema";
import {queryOptions} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";


export type AdminUser = AdminUsersData["items"][number];
export type AdminImportJob = AdminImportsData["items"][number];
export type AdminUsersData = Awaited<ReturnType<typeof rpc.admin.getUsers>>;
export type AdminImportsData = Awaited<ReturnType<typeof rpc.admin.getImports>>;
export type AdminLogFilesData = Awaited<ReturnType<typeof rpc.admin.listLogFiles>>;
export type AdminMissingCoversData = Awaited<ReturnType<typeof rpc.admin.getMissingCovers>>;
export type AdminApiRequestsData = Awaited<ReturnType<typeof rpc.admin.getApiMonitoringStats>>;
export type AdminBookCurationData = Awaited<ReturnType<typeof rpc.admin.getBookCurationInbox>>;
export type AdminMediaRefreshData = Awaited<ReturnType<typeof rpc.admin.getMediaRefreshStats>>;
export type AdminUpdateHistoryData = Awaited<ReturnType<typeof rpc.admin.getAllUpdatesHistory>>;
export type AdminUserOverview = Awaited<ReturnType<typeof rpc.admin.getOverview>>["recentUsers"];
export type AdminInactiveAccountsData = Awaited<ReturnType<typeof rpc.admin.getInactiveAccountDeletions>>;


export const adminAllUpdatesOptions = (filters: SearchType) => queryOptions({
    queryKey: ["admin", "all-updates", filters],
    queryFn: () => rpc.admin.getAllUpdatesHistory(filters),
});


export const adminImportsOptions = (search: AdminImportsSearch) => queryOptions({
    queryKey: ["admin", "imports", search],
    queryFn: () => rpc.admin.getImports(search),
    refetchInterval: 10_000,
});


export const adminMissingCoversOptions = (search: SimpleSearch) => queryOptions({
    queryKey: ["admin", "missing-covers", search],
    queryFn: () => rpc.admin.getMissingCovers(search),
});


export const adminBookCurationOptions = (search: AdminBookCurationSearch) => queryOptions({
    queryKey: ["admin", "book-curation", search],
    queryFn: () => rpc.admin.getBookCurationInbox(search),
});


export const adminBookMergePreviewOptions = (targetBookId: number, sourceBookIds: number[]) => queryOptions({
    queryKey: ["admin", "book-merge-preview", targetBookId, [...sourceBookIds].sort((a, b) => a - b)],
    queryFn: () => rpc.admin.getBookMergePreview({ targetBookId, sourceBookIds }),
});


export const adminImportIssuesOptions = (jobId: number, page: number, enabled: boolean) => queryOptions({
    queryKey: ["admin", "import-issues", jobId, page],
    queryFn: () => rpc.admin.getImportIssues({ jobId, page, perPage: 25 }),
    refetchInterval: 10_000,
    enabled,
});


export const userAdminOptions = (search: SearchType) => queryOptions({
    queryKey: ["admin", "updateUsers", search],
    queryFn: () => rpc.admin.getUsers(search),
});


export const inactiveAccountDeletionsAdminOptions = (search: SearchType) => queryOptions({
    queryKey: ["admin", "inactive-account-deletions", search],
    queryFn: () => rpc.admin.getInactiveAccountDeletions(search),
});


export const adminOverviewOptions = queryOptions({
    queryKey: ["admin", "overview"],
    queryFn: () => rpc.admin.getOverview(),
});


export const adminYearRecapReleasesOptions = queryOptions({
    queryKey: ["admin", "year-recap-releases"],
    queryFn: () => rpc.admin.getYearRecapReleases(),
});


export const adminMediaOverviewOptions = queryOptions({
    queryKey: ["admin", "media-overview"],
    queryFn: () => rpc.admin.getMediaOverview(),
});


export const adminListsOverviewOptions = queryOptions({
    queryKey: ["admin", "lists-overview"],
    queryFn: () => rpc.admin.getListsOverview(),
});


export const adminListsOptions = (search: AdminListsSearch) => queryOptions({
    queryKey: ["admin", "lists", search],
    queryFn: () => rpc.admin.getLists(search),
});


export const adminTasksOptions = queryOptions({
    queryKey: ["admin", "tasks"],
    queryFn: () => rpc.admin.getTasks(),
    staleTime: Infinity,
});


export const adminArchivedTasksOptions = queryOptions({
    queryKey: ["admin", "tasks", "archived"],
    queryFn: () => rpc.admin.getArchivedTasks(),
});


export const adminMediaRefreshOptions = (params: AdminStatsRange = {}) => queryOptions({
    queryKey: ["admin", "media-refresh", params],
    queryFn: () => rpc.admin.getMediaRefreshStats(params),
});


export const adminApiMonitoringOptions = (params: AdminStatsRange = {}) => queryOptions({
    queryKey: ["admin", "api-monitoring", params],
    queryFn: () => rpc.admin.getApiMonitoringStats(params),
});


export const adminLogFilesOptions = queryOptions({
    queryKey: ["admin", "logs", "files"],
    queryFn: () => rpc.admin.listLogFiles(),
    staleTime: 15_000,
});


export const adminLogFileOptions = (fileName: string) => queryOptions({
    queryKey: ["admin", "logs", "file", fileName],
    queryFn: () => rpc.admin.readLogFile({ fileName }),
    staleTime: 5_000,
});
