import {Tag} from "@/shared/types/media-common.types";
import {useAuth} from "@/client/hooks/use-auth";
import {captureEvent} from "@/client/utils/analytics";
import {toast} from "@/client/components/ui/toast";
import {MediaType, TagAction} from "@/shared/utils/enums";
import {UpdatePayload} from "@/shared/types/user-media.types";
import {formatMonthYear} from "@/shared/utils/formatting/date";
import {toActivityDisplayValue} from "@/shared/utils/media/activity";
import {orpc, rpc} from "@/client/rpc/client";
import {invalidateAppQueries} from "@/client/rpc/query-client";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";
import {loggedActivityUpdateTypes, updateUserMediaSchema} from "@/shared/schemas/user-media.schema";
import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/client/utils/achievement-toasts";
import {requestActivityCorrection} from "@/client/components/activity/MonthlyActivityCorrection";
import {createUserMediaCache, userMediaEditKey} from "@/client/rpc/mutations/user-media-cache";


type UpdateUserMediaMutationOptions = {
    loggedAt?: string;
    backlogMode?: boolean;
    source?: "list_dialog" | "details";
};


export const useDeleteProfileUpdateMutation = (username: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.userMedia.deleteUpdates>[0]) => rpc.userMedia.deleteUpdates(input),
        onSuccess: (data, variables) => {
            queryClient.setQueryData(orpc.profile.getRecentFeed.queryKey({ input: { username } }), (oldData) => {
                if (!oldData) return;

                const userUpdates = oldData.filter((up) => !variables.updateIds.includes(up.id));
                if (data && !userUpdates.some((up) => up.id === data.id)) {
                    userUpdates.push(data);
                }

                return userUpdates;
            });
        },
    });
};


export const useDeleteAllUpdatesMutation = () => {
    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.userMedia.deleteUpdates>[0]) => rpc.userMedia.deleteUpdates(input),
        meta: { invalidation: "active" },
    });
};


export const useDeleteHistoryUpdatesMutation = (mediaType: MediaType, mediaId: number) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.userMedia.deleteUpdates>[0]) => rpc.userMedia.deleteUpdates(input),
        onSuccess: (_data, variables) => {
            queryClient.setQueryData(orpc.userMedia.getHistory.queryKey({ input: { mediaType, mediaId } }), (oldData) => {
                if (!oldData) return;
                return oldData.filter((history) => history.id !== variables.updateIds[0]);
            });
        },
    });
};


export const useAddMediaToListMutation = (source: "details" | "quick_add" = "details") => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (input: Parameters<typeof rpc.userMedia.add>[0]) => rpc.userMedia.add(input),
        meta: { successToastMessage: "Media added to your list!" },
        onSuccess: async (data, variables) => {
            captureEvent("media_added", { media_type: variables.mediaType, source });
            maybeTriggerNightOwl(queryClient, currentUser?.id);
            await createUserMediaCache(queryClient, currentUser!.name, variables.mediaType, data.mediaId).add();
        },
    });
};


export const useRemoveMediaFromListMutation = (mediaType: MediaType, mediaId: number) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: (input: Parameters<typeof rpc.userMedia.remove>[0]) => rpc.userMedia.remove(input),
        meta: {
            successToastMessage: "Media removed from your list!",
        },
        onSuccess: async () => {
            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).remove();
        },
    });
};


export const useUpdateUserMediaMutation = (mediaType: MediaType, mediaId: number, options: UpdateUserMediaMutationOptions = {}) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        meta: { invalidation: "none" },
        mutationFn: async ({ payload }: UpdatePayload) => {
            const activityUpdate = loggedActivityUpdateTypes.has(payload.type);

            if (options.backlogMode && !activityUpdate) {
                throw new Error("Progress only can be edited in backlog mode.");
            }

            if (options.backlogMode && activityUpdate && !options.loggedAt) {
                throw new Error("Please choose a backlog date.");
            }

            const payloadWithDate = options.loggedAt && activityUpdate ? { ...payload, loggedAt: options.loggedAt } : payload;

            // Check frontend side
            const result = updateUserMediaSchema.safeParse({ payload: payloadWithDate, mediaType, mediaId });
            if (!result.success) {
                throw new Error(result.error.issues[0].message);
            }

            let response = await rpc.userMedia.update(result.data);
            while (response.kind === "correction-required") {
                const activityCorrection = await requestActivityCorrection(mediaType, response.preview);
                if (!activityCorrection) return null;

                response = await rpc.userMedia.update({ ...result.data, activityCorrection });
            }

            if (response.activityCorrection) {
                const correction = response.activityCorrection;
                const unit = getMediaDefinition(mediaType).progress.unit.short;
                const description = correction.changes.map(change => {
                    const amounts = [];
                    if (change.progressRemoved > 0) amounts.push(`−${toActivityDisplayValue(mediaType, change.progressRemoved)} ${unit}`);
                    if (change.redoRemoved > 0) amounts.push(`−${change.redoRemoved} re-experiences`);
                    return `${formatMonthYear(change.monthBucket)}: ${amounts.join(", ")}`;
                }).join("; ");

                toast.add({
                    type: "success",
                    title: correction.keptHistory ? "Progress updated; activity unchanged." : "Progress and activity corrected.",
                    description: correction.keptHistory ? undefined : description
                        || "There was no matching recorded activity to reduce.",
                });
            }

            return response;
        },
        onMutate: () => Promise.all([
            createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).cancel(),
            queryClient.cancelQueries({ queryKey: orpc.userMedia.getHistory.queryKey({ input: { mediaType, mediaId } }) }),
            ...(mediaType === MediaType.SERIES || mediaType === MediaType.ANIME
                ? [queryClient.cancelQueries({ queryKey: orpc.userMedia.getTvSeasons.queryKey({ input: { mediaType, mediaId, userId: currentUser!.id } }) })]
                : []),
        ]),
        onSuccess: async (data) => {
            if (!data) return;

            captureEvent("media_updated", { media_type: mediaType, source: options.source ?? "details" });
            maybeTriggerNightOwl(queryClient, currentUser?.id);

            const historyKey = orpc.userMedia.getHistory.queryKey({ input: { mediaType, mediaId } });
            const tvSeasonsKey = mediaType === MediaType.SERIES || mediaType === MediaType.ANIME
                ? orpc.userMedia.getTvSeasons.queryKey({ input: { mediaType, mediaId, userId: currentUser!.id } })
                : null;

            // Mark derived screens stale first, then install authoritative editor caches as fresh.
            await Promise.all([
                invalidateAppQueries(queryClient, { refetchType: "none" }),
                queryClient.cancelQueries({ queryKey: historyKey }),
                ...(tvSeasonsKey ? [queryClient.cancelQueries({ queryKey: tvSeasonsKey })] : []),
            ]);

            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).update(data.userMedia);
            queryClient.setQueryData(historyKey, data.history);

            if (tvSeasonsKey && data.seasons) {
                queryClient.setQueryData(tvSeasonsKey, data.seasons);
            }

            // Visible feed on profile updates in background without blocking consecutive edits.
            void queryClient.invalidateQueries({ queryKey: orpc.profile.getRecentFeed.queryKey({ input: { username: currentUser!.name } }) });
        },
    });
};


export const useUpdateUserMediaNotificationsMutation = (mediaType: MediaType, mediaId: number) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: (input: Parameters<typeof rpc.userMedia.updateNotifications>[0]) => rpc.userMedia.updateNotifications(input),
        onSuccess: async (_data, { releaseNotificationsEnabled }) => {
            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).update({ releaseNotificationsEnabled });
        },
    });
};


export const useUpdateCustomCoverMutation = (mediaType: MediaType, mediaId: number, meta?: MutationMeta) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: (input: Parameters<typeof rpc.userMedia.updateCustomCover>[0]) => rpc.userMedia.updateCustomCover(input),
        meta: {
            successToastMessage: "Custom cover updated!",
            ...meta,
        },
        onSuccess: async (data) => {
            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).update({
                customCover: data.customCover,
                ...(data.customCover ? { imageCover: data.customCover } : {}),
            });

            if (!data.customCover) {
                await queryClient.invalidateQueries({ queryKey: orpc.lists.getMediaList.key({ input: { mediaType, username: currentUser!.name } }) });
            }
        },
    });
};


export const useUpdateUserBookDetailsMutation = (mediaId: number, meta?: MutationMeta) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(MediaType.BOOKS, mediaId),
        mutationFn: (input: Parameters<typeof rpc.userMedia.updateBookDetails>[0]) => rpc.userMedia.updateBookDetails(input),
        meta: {
            successToastMessage: "Edition details saved!",
            ...meta,
        },
        onSuccess: async (data) => {
            maybeTriggerNightOwl(queryClient, currentUser?.id);
            await createUserMediaCache(queryClient, currentUser!.name, MediaType.BOOKS, mediaId).update({
                total: data.total,
                pages: data.customPages,
                actualPage: data.actualPage,
                mediaName: data.customTitle,
                customTitle: data.customTitle,
                customPages: data.customPages,
                customLanguage: data.customLanguage,
                customPublisher: data.customPublisher,
                customReleaseDate: data.customReleaseDate,
            });
        },
    });
};


export const useEditTagMutation = (mediaType: MediaType, mediaId?: number, meta?: MutationMeta) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: ({ tag, action }: { tag: Tag; action: TagAction }) => {
            return rpc.userMedia.editTag({ mediaType, mediaId, tag, action });
        },
        meta: { ...meta },
        onMutate: () => queryClient.cancelQueries({ queryKey: orpc.userMedia.getTagNames.queryKey({ input: { mediaType } }) }),
        onSuccess: async (data, { action, tag }) => {
            const tagNamesKey = orpc.userMedia.getTagNames.queryKey({ input: { mediaType } });
            await queryClient.cancelQueries({ queryKey: tagNamesKey });
            queryClient.setQueryData(tagNamesKey, data.tagNames);

            if (mediaId !== undefined && (action === TagAction.ADD || action === TagAction.DELETE_ONE)) {
                await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).editTag(tag, action);
            }
            else {
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: orpc.lists.getFilters.queryKey({ input: { mediaType, username: currentUser!.name } }) }),
                    ...(action === TagAction.RENAME || action === TagAction.DELETE_ALL
                        ? [
                            queryClient.invalidateQueries({ queryKey: orpc.lists.getMediaList.key({ input: { mediaType, username: currentUser!.name } }) }),
                            queryClient.invalidateQueries({ queryKey: orpc.media.getDetails.key({ input: { mediaType } }) }),
                            queryClient.invalidateQueries({ queryKey: orpc.dynamicLists.key() }),
                            queryClient.invalidateQueries({ queryKey: orpc.lists.getViews.key() }),
                        ]
                        : []),
                ]);
            }
        },
    });
};
