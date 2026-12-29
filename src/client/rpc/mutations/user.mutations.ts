import {orpc} from "@/client/rpc/client";
import {useAuth} from "@/client/hooks/use-auth";
import {toast} from "@/client/components/ui/toast";
import {ApiProviderType, SocialState} from "@/shared/utils/enums";
import type {ProviderSearchResults} from "@/shared/types/provider.types";
import {type QueryClient, useMutation, useQueryClient} from "@tanstack/react-query";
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

    return useMutation(orpc.social.follow.mutationOptions({
        onSuccess: ({ status }, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.id), status);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    }));
};


export const useUnfollowMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation(orpc.social.unfollow.mutationOptions({
        onSuccess: (_data, variables) => {
            updateNavbarFollowStatus(queryClient, Number(variables.id), null);
            return invalidateSocialQueries(queryClient, profileUsername);
        },
    }));
};


export const useRespondFollowRequest = createMutationHook(orpc.social.respondToFollowRequest, {
    invalidateKeys: [
        orpc.social.getNotificationsCount.queryKey(),
        orpc.social.getNotifications.queryKey({ input: { type: "social" } }),
    ],
});


export const useDeleteSocialNotif = createMutationHook(orpc.social.deleteSocialNotification, {
    invalidation: "none",
    invalidateKeys: [orpc.social.getNotifications.queryKey({ input: { type: "social" } })],
});


export const useMarkAllNotifAsRead = createMutationHook(orpc.social.markNotificationsRead, {
    invalidation: "none",
    invalidateKeys: [orpc.social.getNotificationsCount.queryKey()],
});


export const useRemoveFollowerMutation = (profileUsername: string) => {
    const queryClient = useQueryClient();

    return useMutation(orpc.social.removeFollower.mutationOptions({
        onSuccess: () => invalidateSocialQueries(queryClient, profileUsername),
    }));
};


export const useGeneralSettingsMutation = createMutationHook(orpc.settings.updateGeneral, {
    successToastMessage: "Your settings have been updated.",
});


export const useListSettingsMutation = createMutationHook(orpc.settings.updateMediaLists, {
    successToastMessage: "Your list settings have been updated.",
});


export const useProfileCustomMutation = createMutationHook(orpc.settings.updateProfileCustom, { invalidation: "active" });


export const useDownloadListAsCSVMutation = createMutationHook(orpc.settings.exportListCsv, { invalidation: "none" });


export const useExportAllListsAsJsonMutation = createMutationHook(orpc.settings.exportAllJson, { invalidation: "none" });


export const usePasswordSettingsMutation = createMutationHook(orpc.settings.changePassword, {
    invalidation: "none",
    successToastMessage: "Your password has been updated.",
});


export const useDeleteAccountMutation = createMutationHook(orpc.settings.deleteAccount, {
    invalidation: "none",
    successToastMessage: "Your account has been deleted.",
});


export const useFeatureFlagMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation(orpc.settings.toggleFeatureFlag.mutationOptions({
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    }));
};


export const useUpdateOnboardingMutation = () => {
    const { refreshCurrentUser } = useAuth();

    return useMutation(orpc.profile.completeOnboarding.mutationOptions({
        meta: { invalidation: "none" },
        onSuccess: () => refreshCurrentUser(),
    }));
};


export const useTogglePinnedAchievementMutation = () => {
    return useMutation(orpc.achievements.togglePin.mutationOptions({
        meta: { invalidation: "active" },
        onSuccess: ({ pinned }) => {
            toast.add({
                type: "success",
                title: pinned ? "Pinned to your profile showcase" : "Removed from profile showcase",
            });
        },
    }));
};


export const useReorderPinnedAchievementsMutation = createMutationHook(orpc.achievements.reorderPins, { invalidation: "active" });
