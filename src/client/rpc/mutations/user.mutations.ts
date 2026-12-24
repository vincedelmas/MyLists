import {useAuth} from "@/client/hooks/use-auth";
import {toast} from "@/client/components/ui/toast";
import {ApiProviderType, SocialState} from "@/shared/utils/enums";
import {ProviderSearchResults} from "@/shared/types/provider.types";
import {QueryClient, useMutation, useQueryClient} from "@tanstack/react-query";
import {rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";
import {notificationsCountOptions, notificationsOptions, profileHeaderOptions} from "@/client/rpc/queries";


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
        mutationFn: (input: Parameters<typeof rpc.social.follow>[0]) => rpc.social.follow(input),
        onSuccess: ({ status }, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.id), status);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    });
};


export const useUnfollowMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.social.unfollow>[0]) => rpc.social.unfollow(input),
        onSuccess: (_data, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.id), null);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    });
};


export const useRespondFollowRequest = createMutationHook(
    (input: Parameters<typeof rpc.social.respondToFollowRequest>[0]) => rpc.social.respondToFollowRequest(input),
    {
        invalidateKeys: [notificationsCountOptions.queryKey, notificationsOptions(false, "social").queryKey],
    },
);


export const useDeleteSocialNotif = createMutationHook(
    (input: Parameters<typeof rpc.social.deleteSocialNotification>[0]) => rpc.social.deleteSocialNotification(input),
    {
        invalidation: "none",
        invalidateKeys: [notificationsOptions(false, "social").queryKey],
    },
);


export const useMarkAllNotifAsRead = createMutationHook(
    (input: Parameters<typeof rpc.social.markNotificationsRead>[0]) => rpc.social.markNotificationsRead(input),
    {
        invalidation: "none",
        invalidateKeys: [notificationsCountOptions.queryKey],
    },
);


export const useRemoveFollowerMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.social.removeFollower>[0]) => rpc.social.removeFollower(input),
        onSuccess: () => invalidateSocialQueries(queryClient, profileUsername),
    });
};


export const useGeneralSettingsMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.updateGeneral>[0]) => rpc.settings.updateGeneral(input),
    { successToastMessage: "Your settings have been updated." },
);


export const useListSettingsMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.updateMediaLists>[0]) => rpc.settings.updateMediaLists(input),
    { successToastMessage: "Your list settings have been updated." },
);


export const useProfileCustomMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.updateProfileCustom>[0]) => rpc.settings.updateProfileCustom(input),
    { invalidation: "active" },
);


export const useDownloadListAsCSVMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.exportListCsv>[0]) => rpc.settings.exportListCsv(input),
    { invalidation: "none" },
);


export const useExportAllListsAsJsonMutation = createMutationHook(
    () => rpc.settings.exportAllJson(),
    { invalidation: "none" },
);


export const usePasswordSettingsMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.changePassword>[0]) => rpc.settings.changePassword(input),
    {
        invalidation: "none",
        successToastMessage: "Your password has been updated.",
    },
);


export const useDeleteAccountMutation = createMutationHook(
    (input: Parameters<typeof rpc.settings.deleteAccount>[0]) => rpc.settings.deleteAccount(input),
    {
        invalidation: "none",
        successToastMessage: "Your account has been deleted.",
    },
);


export const useFeatureFlagMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation({
        mutationFn: () => rpc.settings.toggleFeatureFlag(),
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    });
};


export const useUpdateOnboardingMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation({
        mutationFn: () => rpc.profile.completeOnboarding(),
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    });
};


export const useTogglePinnedAchievementMutation = () => {
    return useMutation({
        mutationFn: (codeName: string) => rpc.achievements.togglePin({ codeName }),
        meta: { invalidation: "active" },
        onSuccess: ({ pinned }) => {
            toast.add({
                type: "success",
                title: pinned ? "Pinned to your profile showcase" : "Removed from profile showcase",
            });
        },
    });
};


export const useReorderPinnedAchievementsMutation = createMutationHook(
    (codeNames: string[]) => rpc.achievements.reorderPins({ codeNames }),
    { invalidation: "active" },
);
