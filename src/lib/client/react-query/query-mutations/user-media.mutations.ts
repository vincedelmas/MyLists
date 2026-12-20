import {Tag} from "@/lib/types/media-common.types";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {captureEvent} from "@/lib/client/analytics";
import {toast} from "@/lib/client/components/ui/toast";
import {MediaType, TagAction} from "@/lib/utils/enums";
import {FormattedError} from "@/lib/utils/error-classes";
import {UpdatePayload} from "@/lib/types/user-media.types";
import {formatMonthYear} from "@/lib/utils/formatting/date";
import {toActivityDisplayValue} from "@/lib/utils/media/activity";
import {postUpdateUserBookDetails} from "@/lib/server/functions/books";
import {invalidateAppQueries} from "@/lib/client/react-query/query-client";
import {getMediaDefinition} from "@/lib/media-definitions/definition.registry";
import {loggedActivityUpdateTypes, updateUserMediaSchema} from "@/lib/schemas/user-media.schema";
import {MutationMeta, useMutation, useQueryClient} from "@tanstack/react-query";
import {maybeTriggerNightOwl} from "@/lib/client/achievements/achievement-toasts";
import {tvSeasonsOptions} from "@/lib/client/react-query/query-options/tv-seasons.options";
import {requestActivityCorrection} from "@/lib/client/components/activity/MonthlyActivityCorrection";
import {createUserMediaCache, userMediaEditKey} from "@/lib/client/react-query/query-mutations/user-media-cache";
import {historyOptions, profileRecentFeedOptions, tagNamesOptions} from "@/lib/client/react-query/query-options";
import {
    postAddMediaToList,
    postDeleteUserUpdates,
    postEditUserTag,
    postRemoveMediaFromList,
    postUpdateUserCustomCover,
    postUpdateUserMedia,
    postUpdateUserMediaNotifications
} from "@/lib/server/functions/user-media";


type UpdateUserMediaMutationOptions = {
    loggedAt?: string;
    backlogMode?: boolean;
    source?: "list_dialog" | "details";
}


export const useDeleteProfileUpdateMutation = (username: string) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteUserUpdates,
        onSuccess: (data, variables) => {
            queryClient.setQueryData(profileRecentFeedOptions(username).queryKey, (oldData) => {
                if (!oldData) return;

                const userUpdates = oldData.filter((up) => !variables.data.updateIds.includes(up.id));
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
        mutationFn: postDeleteUserUpdates,
        meta: { invalidation: "active" },
    });
};


export const useDeleteHistoryUpdatesMutation = (mediaType: MediaType, mediaId: number) => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postDeleteUserUpdates,
        onSuccess: (_data, variables) => {
            queryClient.setQueryData(historyOptions(mediaType, mediaId).queryKey, (oldData) => {
                if (!oldData) return;
                return oldData.filter((history) => history.id !== variables.data.updateIds[0]);
            });
        },
    });
};


export const useAddMediaToListMutation = (source: "details" | "quick_add" = "details") => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: postAddMediaToList,
        meta: { successToastMessage: "Media added to your list!" },
        onSuccess: async (data, variables) => {
            captureEvent("media_added", { media_type: variables.data.mediaType, source });
            maybeTriggerNightOwl(queryClient, currentUser?.id);
            await createUserMediaCache(queryClient, currentUser!.name, variables.data.mediaType, data.mediaId).add();
        }
    });
};


export const useRemoveMediaFromListMutation = (mediaType: MediaType, mediaId: number) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: postRemoveMediaFromList,
        meta: {
            successToastMessage: "Media removed from your list!",
        },
        onSuccess: async () => {
            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).remove();
        }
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
                throw new FormattedError("Progress only can be edited in backlog mode.");
            }

            if (options.backlogMode && activityUpdate && !options.loggedAt) {
                throw new FormattedError("Please choose a backlog date.");
            }

            const payloadWithDate = options.loggedAt && activityUpdate ? { ...payload, loggedAt: options.loggedAt } : payload;

            // Check frontend side
            const result = updateUserMediaSchema.safeParse({ payload: payloadWithDate, mediaType, mediaId });
            if (!result.success) {
                throw new FormattedError(result.error.issues[0].message);
            }

            let response = await postUpdateUserMedia({ data: result.data });
            while (response.kind === "correction-required") {
                const activityCorrection = await requestActivityCorrection(mediaType, response.preview);
                if (!activityCorrection) return null;

                response = await postUpdateUserMedia({ data: { ...result.data, activityCorrection } });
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
            queryClient.cancelQueries({ queryKey: historyOptions(mediaType, mediaId).queryKey }),
            queryClient.cancelQueries({ queryKey: ["tvSeasons", mediaType, mediaId, currentUser!.id] }),
        ]),
        onSuccess: async (data) => {
            if (!data) return;

            captureEvent("media_updated", { media_type: mediaType, source: options.source ?? "details" });
            maybeTriggerNightOwl(queryClient, currentUser?.id);

            // Mark derived screens stale first, then install authoritative editor caches as fresh.
            await Promise.all([
                invalidateAppQueries(queryClient, { refetchType: "none" }),
                queryClient.cancelQueries({ queryKey: historyOptions(mediaType, mediaId).queryKey }),
                queryClient.cancelQueries({ queryKey: ["tvSeasons", mediaType, mediaId, currentUser!.id] }),
            ]);

            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).update(data.userMedia);
            queryClient.setQueryData(historyOptions(mediaType, mediaId).queryKey, data.history);

            if ((mediaType === MediaType.SERIES || mediaType === MediaType.ANIME) && data.seasons) {
                queryClient.setQueryData(tvSeasonsOptions(mediaType, mediaId, currentUser!.id).queryKey, data.seasons);
            }

            // Visible feed on profile updates in background without blocking consecutive edits.
            void queryClient.invalidateQueries({ queryKey: profileRecentFeedOptions(currentUser!.name).queryKey });
        },
    });
};


export const useUpdateUserMediaNotificationsMutation = (mediaType: MediaType, mediaId: number) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: postUpdateUserMediaNotifications,
        onSuccess: async (_data, { data: { releaseNotificationsEnabled } }) => {
            await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).update({ releaseNotificationsEnabled });
        },
    });
};


export const useUpdateCustomCoverMutation = (mediaType: MediaType, mediaId: number, meta?: MutationMeta) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(mediaType, mediaId),
        mutationFn: postUpdateUserCustomCover,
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
                await queryClient.invalidateQueries({ queryKey: ["userList", mediaType, currentUser!.name] });
            }
        },
    });
};


export const useUpdateUserBookDetailsMutation = (mediaId: number, meta?: MutationMeta) => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    return useMutation({
        mutationKey: userMediaEditKey(MediaType.BOOKS, mediaId),
        mutationFn: postUpdateUserBookDetails,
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
        mutationFn: ({ tag, action }: { tag: Tag, action: TagAction }) => {
            return postEditUserTag({ data: { mediaType, mediaId, tag, action } });
        },
        meta: { ...meta },
        onMutate: () => queryClient.cancelQueries({ queryKey: tagNamesOptions(mediaType, false).queryKey }),
        onSuccess: async (data, { action, tag }) => {
            await queryClient.cancelQueries({ queryKey: tagNamesOptions(mediaType, false).queryKey });
            queryClient.setQueryData(tagNamesOptions(mediaType, false).queryKey, data.tagNames);

            if (mediaId !== undefined && (action === TagAction.ADD || action === TagAction.DELETE_ONE)) {
                await createUserMediaCache(queryClient, currentUser!.name, mediaType, mediaId).editTag(tag, action);
            }
            else {
                await Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["listFilters", mediaType, currentUser!.name] }),
                    ...(action === TagAction.RENAME || action === TagAction.DELETE_ALL
                        ? [
                            queryClient.invalidateQueries({ queryKey: ["userList", mediaType, currentUser!.name] }),
                            queryClient.invalidateQueries({ queryKey: ["details", mediaType] }),
                            queryClient.invalidateQueries({ queryKey: ["dynamic-lists"] }),
                        ]
                        : []),
                ]);
            }
        }
    })
};
