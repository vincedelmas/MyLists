import {useAuth} from "@/client/hooks/use-auth";
import {toast} from "@/client/components/ui/toast";
import {ApiProviderType, SocialState} from "@/shared/utils/enums";
import {ProviderSearchResults} from "@/shared/types/provider.types";
import {QueryClient, useMutation, useQueryClient} from "@tanstack/react-query";
import {orpc, rpc} from "@/client/rpc/client";
import {createMutationHook} from "@/client/rpc/mutations/create-mutation-hook";


const invalidateSocialQueries = async (queryClient: QueryClient, username: string) => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.social.getTasteMatches.key() }),
        queryClient.invalidateQueries({ queryKey: orpc.profile.getFollows.key({ input: { username } }) }),
        queryClient.invalidateQueries({ queryKey: orpc.profile.getFollowers.key({ input: { username } }) }),
        queryClient.invalidateQueries({ queryKey: orpc.profile.getHeader.queryKey({ input: { username } }) }),
    ]);
};


const updateNavbarFollowStatus = (queryClient: QueryClient, targetUserId: number, followStatus: SocialState | null) => {
    queryClient.setQueriesData<ProviderSearchResults>({ queryKey: orpc.search.query.key() }, (oldData) => {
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
    rpc.social.respondToFollowRequest,
    {
        invalidateKeys: [
            orpc.social.getNotificationsCount.queryKey(),
            orpc.social.getNotifications.queryKey({ input: { type: "social" } }),
        ],
    },
);


export const useDeleteSocialNotif = createMutationHook(
    rpc.social.deleteSocialNotification,
    {
        invalidation: "none",
        invalidateKeys: [orpc.social.getNotifications.queryKey({ input: { type: "social" } })],
    },
);


export const useMarkAllNotifAsRead = createMutationHook(
    rpc.social.markNotificationsRead,
    {
        invalidation: "none",
        invalidateKeys: [orpc.social.getNotificationsCount.queryKey()],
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
    rpc.settings.updateGeneral,
    { successToastMessage: "Your settings have been updated." },
);


export const useListSettingsMutation = createMutationHook(
    rpc.settings.updateMediaLists,
    { successToastMessage: "Your list settings have been updated." },
);


export const useProfileCustomMutation = createMutationHook(
    rpc.settings.updateProfileCustom,
    { invalidation: "active" },
);


export const useDownloadListAsCSVMutation = createMutationHook(
    rpc.settings.exportListCsv,
    { invalidation: "none" },
);


export const useExportAllListsAsJsonMutation = createMutationHook(
    () => rpc.settings.exportAllJson(),
    { invalidation: "none" },
);


export const usePasswordSettingsMutation = createMutationHook(
    rpc.settings.changePassword,
    {
        invalidation: "none",
        successToastMessage: "Your password has been updated.",
    },
);


export const useDeleteAccountMutation = createMutationHook(
    rpc.settings.deleteAccount,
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
