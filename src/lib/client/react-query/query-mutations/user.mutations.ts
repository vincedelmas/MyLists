import {useAuth} from "@/lib/client/hooks/use-auth";
import {toast} from "@/lib/client/components/ui/toast";
import {ApiProviderType, SocialState} from "@/lib/utils/enums";
import {ProviderSearchResults} from "@/lib/types/provider.types";
import {postUpdateShowOnboarding} from "@/lib/server/functions/user-profile";
import {MutationMeta, QueryClient, useMutation, useQueryClient} from "@tanstack/react-query";
import {markAllNotifAsRead, postDeleteSocialNotif} from "@/lib/server/functions/notifications";
import {postReorderPinnedAchievements, postTogglePinnedAchievement} from "@/lib/server/functions/user-achievements";
import {postFollow, postRemoveFollower, postRespondToFollowRequest, postUnfollow} from "@/lib/server/functions/social";
import {notificationsCountOptions, notificationsOptions, profileHeaderOptions} from "@/lib/client/react-query/query-options";
import {
    getDownloadListAsCSV,
    getExportAllListsAsJson,
    postDeleteUserAccount,
    postGeneralSettings,
    postMediaListSettings,
    postPasswordSettings,
    postProfileCustomSettings,
    postUpdateFeatureFlag
} from "@/lib/server/functions/user-settings";


const invalidateSocialQueries = async (queryClient: QueryClient, username: string) => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tasteMatches"] }),
        queryClient.invalidateQueries({ queryKey: ["follows", username] }),
        queryClient.invalidateQueries({ queryKey: ["followers", username] }),
        queryClient.invalidateQueries({ queryKey: profileHeaderOptions(username).queryKey }),
    ]);
};


const updateNavbarFollowStatus = (queryClient: QueryClient, targetUserId: number, followStatus: SocialState | null) => {
    queryClient.setQueriesData<ProviderSearchResults>({ queryKey: ["navSearch"] }, (oldData) => {
        if (!oldData) return oldData;

        return {
            ...oldData,
            data: oldData.data.map((item) =>
                item.itemType === ApiProviderType.USERS && Number(item.id) === targetUserId
                    ? { ...item, followStatus }
                    : item
            ),
        };
    });
};


export const useFollowMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postFollow,
        onSuccess: ({ status }, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.data.targetUserId), status);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    });
};


export const useUnfollowMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postUnfollow,
        onSuccess: (_data, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.data.targetUserId), null);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    });
};


export const useRespondFollowRequest = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postRespondToFollowRequest,
        onSuccess: async () => {
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: notificationsCountOptions.queryKey }),
                queryClient.invalidateQueries({ queryKey: notificationsOptions(false, "social").queryKey }),
            ]);
        },
    });
};


export const useDeleteSocialNotif = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteSocialNotif,
        meta: { invalidation: "none" },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: notificationsOptions(false, "social").queryKey });
        },
    });
};


export const useMarkAllNotifAsRead = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: markAllNotifAsRead,
        meta: { invalidation: "none" },
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: notificationsCountOptions.queryKey });
        },
    });
};


export const useRemoveFollowerMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postRemoveFollower,
        onSuccess: () => invalidateSocialQueries(queryClient, profileUsername),
    });
};


export const useGeneralSettingsMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: ({ data }: { data: FormData }) => postGeneralSettings({ data }),
        meta: {
            successToastMessage: "Your settings have been updated.",
            ...meta,
        },
    });
};


export const useListSettingsMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postMediaListSettings,
        meta: {
            successToastMessage: "Your list settings have been updated.",
            ...meta,
        },
    });
};


export const useProfileCustomMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postProfileCustomSettings,
        meta: {
            invalidation: "active",
            ...meta,
        },
    });
};


export const useDownloadListAsCSVMutation = () => {
    return useMutation({
        mutationFn: getDownloadListAsCSV,
        meta: { invalidation: "none" },
    });
};


export const useExportAllListsAsJsonMutation = () => {
    return useMutation({
        mutationFn: getExportAllListsAsJson,
        meta: { invalidation: "none" },
    });
};


export const usePasswordSettingsMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postPasswordSettings,
        meta: {
            invalidation: "none",
            successToastMessage: "Your password has been updated.",
            ...meta,
        },
    });
};


export const useDeleteAccountMutation = (meta?: MutationMeta) => {
    return useMutation({
        mutationFn: postDeleteUserAccount,
        meta: {
            invalidation: "none",
            successToastMessage: "Your account has been deleted.",
            ...meta,
        },
    });
};


export const useFeatureFlagMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation({
        mutationFn: postUpdateFeatureFlag,
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    });
};


export const useUpdateOnboardingMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation({
        mutationFn: postUpdateShowOnboarding,
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    });
};


export const useTogglePinnedAchievementMutation = () => {
    return useMutation({
        mutationFn: (codeName: string) => postTogglePinnedAchievement({ data: { codeName } }),
        meta: { invalidation: "active" },
        onSuccess: ({ pinned }) => {
            toast.add({
                type: "success",
                title: pinned ? "Pinned to your profile showcase" : "Removed from profile showcase",
            });
        },
    });
};


export const useReorderPinnedAchievementsMutation = () => {
    return useMutation({
        mutationFn: (codeNames: string[]) => postReorderPinnedAchievements({ data: { codeNames } }),
        meta: { invalidation: "active" },
    });
};
