import {UpdateType} from "@/shared/utils/enums";
import {useNavigate} from "@tanstack/react-router";
import {useAuth} from "@/client/hooks/use-auth";
import {captureEvent} from "@/client/utils/analytics";
import {toast} from "@/client/components/ui/toast";
import {useMutation, useQueryClient} from "@tanstack/react-query";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {profileRecentFeedOptions} from "@/client/react-query/query-options";
import {maybeTriggerNightOwl} from "@/client/utils/achievement-toasts";
import {getContinueMedia, postContinueMedia} from "@/server/functions/continue";
import {userMediaEditKey} from "@/client/react-query/query-mutations/user-media-cache";
import type {ContinueItem, continueOptions} from "@/client/react-query/query-options/continue.options";


export const useContinueMediaMutation = ({ mediaType, mediaId, mediaName }: ContinueItem) => {
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: () => postContinueMedia({ data: { mediaType, mediaId } }),
        onMutate: () => {
            return queryClient.cancelQueries({ queryKey: ["continue", currentUser!.name] });
        },
        onSuccess: async ({ item, completed }) => {
            captureEvent("media_updated", { media_type: mediaType, source: "continue" });
            if (item || completed) {
                maybeTriggerNightOwl(queryClient, currentUser?.id);
            }
            const queryKey = ["continue", currentUser!.name];

            // Refetching started during save must not overwrite result
            await queryClient.cancelQueries({ queryKey });
            const readyToComplete = item !== null && getMediaDefinition(mediaType).continue.getUpdate(item)?.type === UpdateType.STATUS;

            for (const [key] of queryClient.getQueriesData({ queryKey })) {
                const filters = key[2] as ReturnType<typeof continueOptions>["queryKey"][2] | undefined;
                const hideItem = !item || ((filters?.preview || filters?.progress === "active") && readyToComplete);

                queryClient.setQueryData<Awaited<ReturnType<typeof getContinueMedia>>>(key, oldData => {
                    if (!oldData) return;
                    return {
                        ...oldData,
                        items: oldData.items.flatMap(previous => previous.mediaType === mediaType && previous.mediaId === mediaId
                            ? hideItem ? [] : [item!]
                            : [previous]),
                    };
                });
            }

            // Keep current page in place while clicking, nav reloads its stale ordering
            void Promise.all([
                queryClient.invalidateQueries({ queryKey, refetchType: completed ? "active" : "none" }),
                ...(readyToComplete ? [void queryClient.invalidateQueries({ queryKey: [...queryKey, { preview: true }] })] : []),
                queryClient.invalidateQueries({ queryKey: profileRecentFeedOptions(currentUser!.name).queryKey }),
            ]);

            if (completed) {
                toast.add({
                    timeout: 6000,
                    type: "success",
                    description: mediaName,
                    title: "Marked completed",
                    actionProps: {
                        children: "View details",
                        onClick: () => void navigate({ to: "/details/$mediaType/$mediaId", params: { mediaType, mediaId } }),
                    },
                });
            }
        },
    });
};
