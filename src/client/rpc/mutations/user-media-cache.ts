import {orpc} from "@/client/rpc/client";
import type {Tag} from "@/shared/types/media-common.types";
import {type MediaType, TagAction} from "@/shared/utils/enums";
import {hashKey, Mutation, QueryClient, QueryFilters} from "@tanstack/react-query";
import type {ListPagination, UserMedia, UserMediaItem} from "@/client/rpc/types";


type MediaListData = {
    results: {
        items: UserMediaItem[];
        pagination: ListPagination;
    };
};


export const userMediaEditKey = (mediaType: MediaType, mediaId?: number) => {
    return ["userMediaEdit", mediaType, mediaId] as const;
};


export const createUserMediaCache = (queryClient: QueryClient, username: string, mediaType: MediaType, mediaId: number) => {
    const allListsKey = orpc.lists.getMediaList.key({ input: { mediaType } });
    const listsKey = orpc.lists.getMediaList.key({ input: { mediaType, username } });
    const headerKey = orpc.lists.getHeader.queryKey({ input: { mediaType, username } });
    const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType, mediaId } });

    const cancel = (allLists = false) => Promise.all([
        queryClient.cancelQueries({ queryKey: detailsKey, exact: true }),
        queryClient.cancelQueries({ queryKey: allLists ? allListsKey : listsKey }),
    ]);

    const updateDetailsUserMedia = (updater: (userMedia: UserMedia) => UserMedia) => {
        queryClient.setQueryData(detailsKey, (oldData) => oldData?.userMedia
            ? { ...oldData, userMedia: updater(oldData.userMedia) } as typeof oldData
            : oldData);
    };

    const updateLists = (filters: QueryFilters, updater: (items: UserMediaItem[]) => UserMediaItem[]) => {
        queryClient.setQueriesData<MediaListData>(filters, (oldData) => oldData && ({
            ...oldData,
            results: { ...oldData.results, items: updater(oldData.results.items) },
        }));
    };

    const setOtherUsersCommon = (common: boolean) => updateLists(
        {
            queryKey: allListsKey,
            predicate: (query) => (query.queryKey[1] as { input?: { username?: string } } | undefined)?.input?.username !== username,
        },
        (items) => items.map(i => i.mediaId === mediaId ? { ...i, common } : i),
    );

    const invalidateUserListAndHeader = () => Promise.all([
        queryClient.invalidateQueries({ queryKey: listsKey }),
        queryClient.invalidateQueries({ queryKey: headerKey }),
    ]);

    return {
        cancel,

        async update(patch: Partial<UserMedia> & { tags?: never; mediaName?: string; pages?: number; imageCover?: string }) {
            await cancel();
            const { mediaName: _mediaName, pages: _pages, imageCover: _imageCover, ...userMediaPatch } = patch;

            updateDetailsUserMedia((userMedia) => ({ ...userMedia, ...userMediaPatch }));
            updateLists({ queryKey: listsKey }, (items) => items.map(i => i.mediaId === mediaId
                ? { ...i, ...Object.fromEntries(Object.entries(patch).filter(([key, value]) => key in i && value !== undefined)) }
                : i));

            await queryClient.invalidateQueries({ queryKey: listsKey, refetchType: "none" });
        },

        async editTag(tag: Tag, action: typeof TagAction.ADD | typeof TagAction.DELETE_ONE) {
            await cancel();

            updateDetailsUserMedia((userMedia) => ({
                ...userMedia,
                tags: action === TagAction.ADD
                    ? [...userMedia.tags.filter(item => item.name !== tag.name), { name: tag.name }]
                    : userMedia.tags.filter(item => item.name !== tag.name),
            }));
        },

        async add() {
            await cancel(true);
            setOtherUsersCommon(true);

            await Promise.all([
                queryClient.invalidateQueries({ queryKey: listsKey }),
                queryClient.invalidateQueries({ queryKey: detailsKey, exact: true }),
            ]);
        },

        async remove() {
            await cancel(true);
            queryClient.setQueryData(detailsKey, oldData => oldData && ({ ...oldData, userMedia: null }));
            updateLists({ queryKey: listsKey }, (items) => items.filter(item => item.mediaId !== mediaId));
            setOtherUsersCommon(false);

            await invalidateUserListAndHeader();
        },

        startEditing() {
            const mutations = queryClient.getMutationCache();

            const key = userMediaEditKey(mediaType, mediaId);
            const edits = new Set<Mutation>(mutations.findAll({ mutationKey: key, status: "pending" }));

            const stop = mutations.subscribe(event => {
                if (event.type === "updated" && event.action.type === "pending"
                    && hashKey(event.mutation.options.mutationKey ?? []) === hashKey(key)) {
                    edits.add(event.mutation);
                }
            });

            return {
                stop,
                async finish() {
                    stop();
                    const pending = [...edits].filter(mutation => mutation.state.status === "pending");

                    if (pending.length) {
                        await new Promise<void>(resolve => {
                            const unsubscribe = mutations.subscribe(() => {
                                if (pending.every(mutation => mutation.state.status !== "pending")) {
                                    unsubscribe();
                                    resolve();
                                }
                            });
                        });
                    }

                    // A canceled activity correction resolves successfully with null, without saving.
                    const saved = [...edits].some(mutation => mutation.state.status === "success" && mutation.state.data !== null);
                    if (saved) await invalidateUserListAndHeader();

                    return saved;
                },
            };
        },
    };
};
