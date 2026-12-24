import {queryOptions} from "@tanstack/react-query";
import type {NotifTab} from "@/shared/schemas/social.schema";
import {rpc} from "@/client/rpc/client";


export const notificationsCountOptions = queryOptions({
    queryKey: ["notification-counts"],
    queryFn: () => rpc.social.getNotificationsCount(),
    refetchInterval: 30 * 60 * 1000,
    meta: { errorToastMessage: "An error occurred getting your notifications count." },
});


export const notificationsOptions = (open: boolean, activeTab: NotifTab) => queryOptions({
    queryKey: ["notifications", activeTab],
    queryFn: () => rpc.social.getNotifications({ type: activeTab }),
    meta: { errorToastMessage: "An error occurred fetching the notifications." },
    staleTime: 0,
    enabled: open,
});
