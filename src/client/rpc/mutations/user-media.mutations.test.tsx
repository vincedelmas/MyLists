import {beforeEach, afterEach, describe, expect, it, vi} from "vitest";
import {MutationObserver, type QueryClient, QueryObserver} from "@tanstack/react-query";
import {ApiProviderType, MediaType, Status, TagAction, UpdateType} from "@/shared/utils/enums";
import {orpc} from "@/client/rpc/client";
import {createAppQueryClient} from "@/client/rpc/query-client";
import {createUserMediaCache} from "@/client/rpc/mutations/user-media-cache";
import {
    useAddMediaToListMutation,
    useEditTagMutation,
    useRemoveMediaFromListMutation,
    useUpdateCustomCoverMutation,
    useUpdateUserMediaMutation,
    useUpdateUserMediaNotificationsMutation,
} from "./user-media.mutations";


const server = vi.hoisted(() => ({
    capture: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    cover: vi.fn(),
    notifications: vi.fn(),
    deleteUpdates: vi.fn(),
    activityStats: vi.fn(),
    listFilters: vi.fn(),
    editTag: vi.fn(),
    tagNames: vi.fn(),
    correction: vi.fn(),
    toast: vi.fn(),
}));

vi.mock("@/client/utils/analytics", () => ({ captureEvent: server.capture }));

let queryClient: QueryClient;

vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...await importOriginal<typeof import("@tanstack/react-query")>(),
    useQueryClient: () => queryClient,
    useMutation: (options: ConstructorParameters<typeof MutationObserver>[1]) => {
        const observer = new MutationObserver(queryClient, options);
        return { mutateAsync: observer.mutate.bind(observer) };
    },
}));

vi.mock("@/client/hooks/use-auth", () => ({ useAuth: () => ({ currentUser: { id: 1, name: "alice" } }) }));
vi.mock("@/client/components/ui/toast", () => ({ toast: { add: server.toast } }));
vi.mock("@/client/utils/achievement-toasts", () => ({
    maybeTriggerNightOwl: vi.fn(),
    enqueueAchievementToasts: vi.fn(),
    invalidateAchievementQueries: vi.fn(),
}));
vi.mock("@/client/components/activity/MonthlyActivityCorrection", () => ({
    requestActivityCorrection: server.correction,
}));
vi.mock("@orpc/client", async (importOriginal) => ({
    ...await importOriginal<typeof import("@orpc/client")>(),
    createORPCClient: () => ({
        auth: { getCurrentUser: vi.fn(), getMethods: vi.fn() },
        admin: { getTasks: vi.fn() },
        activity: { get: vi.fn(), getStats: server.activityStats },
        dynamicLists: { get: vi.fn() },
        lists: {
            getContinue: vi.fn(),
            getFilters: server.listFilters,
            getHeader: vi.fn(),
            getMediaList: vi.fn(),
            getViews: vi.fn(),
        },
        media: { checkGameHltb: vi.fn(), getDetails: vi.fn(), getReleaseCalendar: vi.fn() },
        profile: {
            get: vi.fn(),
            getAllUpdates: vi.fn(),
            getHeader: vi.fn(),
            getOwnPins: vi.fn(),
            getPins: vi.fn(),
            getRecentFeed: vi.fn(),
            getSummary: vi.fn(),
        },
        search: { query: vi.fn() },
        stats: { getYearRecap: vi.fn() },
        userMedia: {
            add: server.add,
            update: server.update,
            remove: server.remove,
            updateCustomCover: server.cover,
            updateNotifications: server.notifications,
            deleteUpdates: server.deleteUpdates,
            editTag: server.editTag,
            getHistory: vi.fn(),
            getTagNames: server.tagNames,
            getTvSeasons: vi.fn(),
            updateBookDetails: vi.fn(),
        },
    }),
}));
vi.mock("@/client/components/media/base/UserMediaDetails", () => ({ UserMediaDetails: () => null }));
vi.mock("@/client/components/ui/dialog", () => ({
    Dialog: () => null,
    DialogContent: () => null,
    DialogDescription: () => null,
    DialogHeader: () => null,
    DialogTitle: () => null,
}));

const seedQuery = (options: { queryKey: readonly unknown[]; meta?: Record<string, unknown> }, data: unknown) => {
    queryClient.getQueryCache().build(queryClient, options as never).setData(data as never);
};

const queryKey = orpc.lists.getMediaList.queryKey({
    input: { mediaType: MediaType.SERIES, username: "alice", args: { status: [Status.IN_PROGRESS] as Status[] } },
});
const item = { currentEpisode: 0, mediaId: 1, status: Status.IN_PROGRESS, rating: null, comment: "Review", customCover: null };
const initialList = {
    results: {
        items: [item],
        pagination: { page: 1, perPage: 25, totalItems: 26, totalPages: 2 },
    },
};
const refreshedList = {
    results: {
        items: [{ ...item, mediaId: 2 }],
        pagination: { page: 1, perPage: 25, totalItems: 25, totalPages: 1 },
    },
};
let fetchList: ReturnType<typeof vi.fn<() => Promise<typeof refreshedList>>>;
let unsubscribe: () => void;

let editing: ReturnType<ReturnType<typeof createUserMediaCache>["startEditing"]>;
const closeDialog = async (onEdited?: () => Promise<void>) => {
    if (await editing.finish()) await onEdited?.();
};

beforeEach(() => {
    vi.clearAllMocks();
    queryClient = createAppQueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    editing = createUserMediaCache(queryClient, "alice", MediaType.SERIES, 1).startEditing();
    queryClient.setQueryData(queryKey, initialList as never);
    fetchList = vi.fn().mockResolvedValue(refreshedList);
    const observer = new QueryObserver(queryClient, { queryKey, queryFn: fetchList });
    unsubscribe = observer.subscribe(() => {});
});

afterEach(() => {
    editing.stop();
    unsubscribe();
    queryClient.clear();
});

describe("list filter freshness", () => {
    it("marks tag names and counts stale for next load after removing the last tagged title", async () => {
        const namesOptions = orpc.userMedia.getTagNames.queryOptions({ input: { mediaType: MediaType.MOVIES } });
        const listFiltersKey = orpc.lists.getFilters.queryKey({ input: { mediaType: MediaType.MOVIES, username: "alice" } });
        const excludedOptions = orpc.auth.getCurrentUser.queryOptions();
        queryClient.setQueryData(namesOptions.queryKey, [{ name: "Favorites" }] as never);
        queryClient.setQueryData(listFiltersKey, { activityYears: [], mediaFilters: { movies: { tags: [{ name: "Favorites" }] } } } as never);
        seedQuery(excludedOptions, { id: 1, name: "alice" });
        const fetchFilters = vi.fn().mockResolvedValue({ activityYears: [], mediaFilters: { movies: { tags: [] } } });

        server.remove.mockResolvedValueOnce(undefined);
        server.tagNames.mockResolvedValueOnce([]);
        await useRemoveMediaFromListMutation(MediaType.MOVIES, 3)
            .mutateAsync({ mediaType: MediaType.MOVIES, mediaId: 3 });

        expect(queryClient.getQueryState(listFiltersKey)?.isInvalidated).toBe(true);
        expect(await queryClient.query({ queryKey: listFiltersKey, queryFn: fetchFilters })).toEqual({ activityYears: [], mediaFilters: { movies: { tags: [] } } });
        expect(fetchFilters).toHaveBeenCalledTimes(1);
        expect(await queryClient.query(namesOptions)).toEqual([]);
        expect(server.tagNames).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryState(excludedOptions.queryKey)?.isInvalidated).toBe(false);
    });

    it.each([TagAction.RENAME, TagAction.DELETE_ALL])("refreshes tracking tags and cached tag names after %s", async action => {
        const listKey = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.MOVIES, username: "alice", args: {} } });
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.MOVIES, mediaId: 3 } });
        const namesKey = orpc.userMedia.getTagNames.queryKey({ input: { mediaType: MediaType.MOVIES } });
        const pinsKey = orpc.profile.getPins.queryKey({ input: { username: "alice" } });
        const excludedOptions = orpc.search.query.queryOptions({ input: { query: "test", page: 1, apiProvider: ApiProviderType.TMDB } });
        const previous = [{ name: "Old name" }, { name: "Keep" }];
        const tags = action === TagAction.RENAME ? [{ name: "New name" }, { name: "Keep" }] : [{ name: "Keep" }];
        queryClient.setQueryData(namesKey, previous as never);
        queryClient.setQueryData(pinsKey, { items: [], activeMediaTypes: [] } as never);
        seedQuery(excludedOptions, { data: [] });
        for (const key of [listKey, detailsKey]) queryClient.setQueryData(key, { tags: previous } as never);
        const fetchMoviesList = vi.fn().mockResolvedValue({ tags });
        const stopMoviesList = new QueryObserver(queryClient, { queryKey: listKey, queryFn: fetchMoviesList }).subscribe(() => {});
        server.editTag.mockResolvedValueOnce({ tagNames: tags });

        try {
            await useEditTagMutation(MediaType.MOVIES).mutateAsync({
                action,
                tag: action === TagAction.RENAME ? { name: "New name", oldName: "Old name" } : { name: "Old name" },
            });

            expect(queryClient.getQueryData(namesKey)).toEqual(tags);
            expect(queryClient.getQueryState(namesKey)?.isInvalidated).toBe(false);
            expect(server.tagNames).not.toHaveBeenCalled();
            expect(fetchMoviesList).toHaveBeenCalledTimes(1);
            expect(queryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);
            expect(queryClient.getQueryState(pinsKey)?.isInvalidated).toBe(true);
            expect(queryClient.getQueryState(excludedOptions.queryKey)?.isInvalidated).toBe(false);
        }
        finally { stopMoviesList(); }
    });

});

describe("profile progress refresh", () => {
    it.each([Status.IN_PROGRESS, Status.COMPLETED])("marks derived views stale without refetching and refreshes only the feed (%s)", async status => {
        const backgroundOptions = [
            orpc.lists.getContinue.queryOptions({ input: { username: "alice" } }),
            orpc.profile.get.queryOptions({ input: { username: "alice" } }),
            orpc.profile.getSummary.queryOptions({ input: { username: "alice" } }),
            orpc.profile.getHeader.queryOptions({ input: { username: "alice" } }),
            orpc.lists.getHeader.queryOptions({ input: { mediaType: MediaType.SERIES, username: "alice" } }),
            orpc.profile.getAllUpdates.queryOptions({ input: { username: "alice" } }),
            orpc.profile.getPins.queryOptions({ input: { username: "alice" } }),
            orpc.stats.getYearRecap.queryOptions({ input: { username: "alice", year: 2026 } }),
            orpc.activity.getStats.queryOptions({ input: { username: "alice", year: "2026", month: "01", view: "month" } }),
        ];
        const excludedOptions = [
            orpc.auth.getCurrentUser.queryOptions(),
            orpc.auth.getMethods.queryOptions(),
            orpc.search.query.queryOptions({ input: { query: "test", page: 1, apiProvider: ApiProviderType.TMDB } }),
            orpc.media.checkGameHltb.queryOptions({ input: { mediaType: MediaType.GAMES, mediaId: 1 } }),
            orpc.admin.getTasks.queryOptions(),
        ];
        const feedOptions = orpc.profile.getRecentFeed.queryOptions({ input: { username: "alice" } });
        const allOptions = [feedOptions, ...backgroundOptions, ...excludedOptions];
        const queries = allOptions.map(options => {
            seedQuery(options, { version: "before" });
            const fetch = vi.fn().mockResolvedValue({ version: "after" });
            const observer = new QueryObserver(queryClient, { ...options, queryFn: fetch } as never);
            return { key: options.queryKey, fetch, unsubscribe: observer.subscribe(() => {}) };
        });

        try {
            server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, currentEpisode: 10, status } });
            await useUpdateUserMediaMutation(MediaType.SERIES, 1)
                .mutateAsync({ payload: { type: UpdateType.TV, currentEpisode: 10 } });

            await vi.waitFor(() => expect(queryClient.getQueryData(feedOptions.queryKey)).toEqual({ version: "after" }));

            for (const query of queries.slice(1, 1 + backgroundOptions.length)) {
                expect(query.fetch).not.toHaveBeenCalled();
                expect(queryClient.getQueryState(query.key)?.isInvalidated).toBe(true);
                expect(queryClient.getQueryData(query.key)).toEqual({ version: "before" });
            }
            for (const query of queries.slice(1 + backgroundOptions.length)) {
                expect(query.fetch).not.toHaveBeenCalled();
                expect(queryClient.getQueryState(query.key)?.isInvalidated).toBe(false);
                expect(queryClient.getQueryData(query.key)).toEqual({ version: "before" });
            }
        }
        finally { queries.forEach(query => query.unsubscribe()); }
    });

});


describe("activity correction choices", () => {
    const preview = { version: "a".repeat(64), progressRemoved: 20, redoRemoved: 0, months: [] };
    const payload = { type: UpdateType.TV, currentEpisode: 3 };

    it("submits the chosen month, refreshes activity, and reports the applied correction", async () => {
        const activityKey = orpc.activity.get.queryKey({
            input: { username: "alice", year: "2026", month: "08", view: "month", activeTab: "all", sorting: "latest", page: 1, hiddenOnly: false, activityKind: "all" } as never,
        });
        queryClient.setQueryData(activityKey, { total: 120 } as never);
        const choice = { version: preview.version, startMonth: "2026-08" };
        server.update.mockResolvedValueOnce({ kind: "correction-required", preview })
            .mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, currentEpisode: 3 },
                activityCorrection: { changes: [], unrecordedProgress: 0, unrecordedRedo: 0, keptHistory: false } });
        server.correction.mockResolvedValueOnce(choice);

        await useUpdateUserMediaMutation(MediaType.SERIES, 1).mutateAsync({ payload });

        expect(server.update).toHaveBeenLastCalledWith({ mediaType: MediaType.SERIES, mediaId: 1, payload, activityCorrection: choice });
        expect(queryClient.getQueryState(activityKey)?.isInvalidated).toBe(true);
        expect((queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items[0]).toMatchObject({ currentEpisode: 3 });
        expect(server.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Progress and activity corrected." }));
    });

    it("asks again when another edit changes the preview before confirmation", async () => {
        const changedPreview = { ...preview, version: "b".repeat(64), progressRemoved: 30 };
        server.update.mockResolvedValueOnce({ kind: "correction-required", preview })
            .mockResolvedValueOnce({ kind: "correction-required", preview: changedPreview });
        server.correction.mockResolvedValueOnce({ version: preview.version }).mockResolvedValueOnce(null);

        await useUpdateUserMediaMutation(MediaType.SERIES, 1).mutateAsync({ payload });

        expect(server.correction).toHaveBeenNthCalledWith(2, MediaType.SERIES, changedPreview);
        expect(queryClient.getQueryData(queryKey)).toEqual(initialList);
        expect(server.toast).not.toHaveBeenCalled();
    });
});


describe("list editing refresh timing", () => {

    it("keeps a newly completed item in the In Progress list for rating until the dialog closes", async () => {
        const mutation = useUpdateUserMediaMutation(MediaType.SERIES, 1);
        server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, status: Status.COMPLETED } });
        await mutation.mutateAsync({ payload: { type: UpdateType.STATUS, status: Status.COMPLETED } });
        server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, status: Status.COMPLETED, rating: 8 } });
        await mutation.mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } });

        expect(fetchList).not.toHaveBeenCalled();
        expect((queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items).toEqual([
            { ...item, status: Status.COMPLETED, rating: 8 },
        ]);

        await closeDialog();
        expect(fetchList).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryData(queryKey)).toEqual(refreshedList);
    });

});


describe("immediate saved media feedback", () => {
    it("applies consecutive saves while the feed is stalled and ignores an older list response", async () => {
        const slowFeed = Promise.withResolvers<string[]>();
        const staleList = Promise.withResolvers<typeof initialList>();
        const feedKey = orpc.profile.getRecentFeed.queryKey({ input: { username: "alice" } });
        queryClient.setQueryData(feedKey, ["before"] as never);
        const observer = new QueryObserver(queryClient, { queryKey: feedKey, queryFn: () => slowFeed.promise });
        const stopFeed = observer.subscribe(() => {});
        fetchList.mockReturnValueOnce(staleList.promise);
        const staleFetch = queryClient.refetchQueries({ queryKey }).catch(() => {});
        try {
            const mutation = useUpdateUserMediaMutation(MediaType.SERIES, 1);
            for (const rating of [7, 8]) {
                server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, rating } });
                await mutation.mutateAsync({ payload: { type: UpdateType.RATING, rating } });
                expect((queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items[0].rating).toBe(rating);
                expect(queryClient.getQueryState(feedKey)?.fetchStatus).toBe("fetching");
            }
            staleList.resolve(initialList);
            await staleFetch;
            expect((queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items[0].rating).toBe(8);
        }
        finally {
            slowFeed.resolve(["after"]);
            staleList.resolve(initialList);
            stopFeed();
        }
    });

    it("marks derived queries stale in background without refetching and keeps excluded static queries fresh", async () => {
        const backgroundOptions = [
            orpc.lists.getContinue.queryOptions({ input: { username: "alice" } }),
            orpc.media.getReleaseCalendar.queryOptions({ input: { startDate: "2026-08-01", endDate: "2026-08-31" } }),
            orpc.profile.getHeader.queryOptions({ input: { username: "alice" } }),
            orpc.lists.getHeader.queryOptions({ input: { mediaType: MediaType.SERIES, username: "alice" } }),
            orpc.activity.getStats.queryOptions({ input: { username: "alice", year: "2026", month: "08", view: "month" } }),
            orpc.profile.getSummary.queryOptions({ input: { username: "alice" } }),
        ];
        const excludedOptions = [
            orpc.auth.getCurrentUser.queryOptions(),
            orpc.search.query.queryOptions({ input: { query: "series", page: 1, apiProvider: ApiProviderType.TMDB } }),
            orpc.auth.getMethods.queryOptions(),
        ];
        const activeWatchers = [...backgroundOptions, ...excludedOptions].map(options => {
            seedQuery(options, { before: true });
            const fetch = vi.fn().mockResolvedValue({ after: true });
            const observer = new QueryObserver(queryClient, { ...options, queryFn: fetch } as never);
            return { key: options.queryKey, fetch, unsubscribe: observer.subscribe(() => {}) };
        });

        try {
            server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, rating: 8 } });
            await useUpdateUserMediaMutation(MediaType.SERIES, 1)
                .mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } });

            for (const watcher of activeWatchers.slice(0, backgroundOptions.length)) {
                expect(watcher.fetch).not.toHaveBeenCalled();
                expect(queryClient.getQueryState(watcher.key)?.isInvalidated).toBe(true);
            }
            for (const watcher of activeWatchers.slice(backgroundOptions.length)) {
                expect(watcher.fetch).not.toHaveBeenCalled();
                expect(queryClient.getQueryState(watcher.key)?.isInvalidated).toBe(false);
            }
        }
        finally { activeWatchers.forEach(watcher => watcher.unsubscribe()); }
    });
});


describe("media identity cache synchronization", () => {
    it("updates details and every cached own list without changing another user's tracking data", async () => {
        const secondPage = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.SERIES, username: "alice", args: { page: 2 } } });
        const otherUser = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.SERIES, username: "bob", args: {} } });
        const otherMedia = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.BOOKS, username: "alice", args: {} } });
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        const details = { media: { name: "Title" }, userMedia: { ...item, tags: [{ name: "Keep" }] } };
        for (const key of [secondPage, otherUser, otherMedia]) queryClient.setQueryData(key, initialList as never);
        queryClient.setQueryData(detailsKey, details as never);
        server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, rating: 8 } });

        await useUpdateUserMediaMutation(MediaType.SERIES, 1)
            .mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } });

        for (const key of [queryKey, secondPage]) {
            expect((queryClient.getQueryData(key) as typeof initialList | undefined)?.results.items[0].rating).toBe(8);
        }
        expect(queryClient.getQueryData(detailsKey)).toEqual({
            ...details, userMedia: { ...details.userMedia, rating: 8 },
        });
        for (const key of [otherUser, otherMedia]) expect(queryClient.getQueryData(key)).toEqual(initialList);
        expect(fetchList).not.toHaveBeenCalled();
    });

    it("waits for this title's save on close, but not another title of the same media type", async () => {
        const selected = Promise.withResolvers<{ kind: "saved"; userMedia: typeof item }>();
        const other = Promise.withResolvers<{ kind: "saved"; userMedia: typeof item }>();
        server.update.mockReturnValueOnce(selected.promise).mockReturnValueOnce(other.promise);
        const saving = useUpdateUserMediaMutation(MediaType.SERIES, 1)
            .mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } });
        await vi.waitFor(() => expect(server.update).toHaveBeenCalledTimes(1));
        const otherSaving = useUpdateUserMediaMutation(MediaType.SERIES, 2)
            .mutateAsync({ payload: { type: UpdateType.RATING, rating: 6 } });
        await vi.waitFor(() => expect(server.update).toHaveBeenCalledTimes(2));
        const onEdited = vi.fn().mockResolvedValue(undefined);
        const closing = closeDialog(onEdited);

        try {
            expect(fetchList).not.toHaveBeenCalled();
            expect(onEdited).not.toHaveBeenCalled();
            selected.resolve({ kind: "saved", userMedia: item });
            await saving;
            await vi.waitFor(() => expect(onEdited).toHaveBeenCalledTimes(1));
            await closing;
            expect(queryClient.isMutating({ mutationKey: ["userMediaEdit", MediaType.SERIES, 2] })).toBe(1);
            expect(fetchList).toHaveBeenCalledTimes(1);
        }
        finally {
            selected.resolve({ kind: "saved", userMedia: item });
            other.resolve({ kind: "saved", userMedia: { ...item, mediaId: 2 } });
            await Promise.all([saving, otherSaving, closing]);
        }
    });

    it("adds by identity and updates membership without overwriting another user's rating", async () => {
        const otherUser = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.SERIES, username: "bob", args: {} } });
        const otherList = { results: { ...initialList.results, items: [{ ...item, rating: 4, common: false }] } };
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        queryClient.setQueryData(otherUser, otherList as never);
        queryClient.setQueryData(detailsKey, { media: {}, userMedia: null } as never);
        server.add.mockResolvedValueOnce(item);

        await useAddMediaToListMutation().mutateAsync({ mediaType: MediaType.SERIES, mediaId: 1 });

        expect((queryClient.getQueryData(otherUser) as typeof otherList | undefined)?.results.items[0]).toMatchObject({ rating: 4, common: true });
        expect(queryClient.getQueryState(detailsKey)?.isInvalidated).toBe(true);
        expect(fetchList).toHaveBeenCalledTimes(1);
    });

    it("removes own entries and membership while preserving other users' entries", async () => {
        // An inactive list exposes the immediate cache update before the next server read.
        unsubscribe();
        const otherUser = orpc.lists.getMediaList.queryKey({ input: { mediaType: MediaType.SERIES, username: "bob", args: {} } });
        const otherList = { results: { ...initialList.results, items: [{ ...item, rating: 4, common: true }] } };
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        queryClient.setQueryData(otherUser, otherList as never);
        queryClient.setQueryData(detailsKey, { media: {}, userMedia: item } as never);
        server.remove.mockResolvedValueOnce(undefined);

        await useRemoveMediaFromListMutation(MediaType.SERIES, 1)
            .mutateAsync({ mediaType: MediaType.SERIES, mediaId: 1 });

        expect((queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items).toEqual([]);
        expect((queryClient.getQueryData(otherUser) as typeof otherList | undefined)?.results.items).toEqual([{ ...item, rating: 4, common: false }]);
        expect(queryClient.getQueryData(detailsKey)).toEqual({ media: {}, userMedia: null });
    });

    it("refetches a mounted tracking list and its header after removal so pagination and level stay fresh", async () => {
        const headerKey = orpc.lists.getHeader.queryKey({ input: { mediaType: MediaType.SERIES, username: "alice" } });
        queryClient.setQueryData(headerKey, { timeSpent: 120 } as never);
        const fetchHeader = vi.fn().mockResolvedValue({ timeSpent: 60 });
        const stopHeader = new QueryObserver(queryClient, { queryKey: headerKey, queryFn: fetchHeader }).subscribe(() => {});
        server.remove.mockResolvedValueOnce(undefined);

        try {
            await useRemoveMediaFromListMutation(MediaType.SERIES, 1)
                .mutateAsync({ mediaType: MediaType.SERIES, mediaId: 1 });

            expect(fetchList).toHaveBeenCalledTimes(1);
            expect(fetchHeader).toHaveBeenCalledTimes(1);
            expect(queryClient.getQueryData(queryKey)).toEqual(refreshedList);
            expect(queryClient.getQueryData(headerKey)).toEqual({ timeSpent: 60 });
        }
        finally { stopHeader(); }
    });

    it.each([TagAction.ADD, TagAction.DELETE_ONE])("updates editor tags after %s and preserves list tag IDs until close", async action => {
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        const tag = { name: "Favorites" };
        const details = { media: {}, userMedia: { ...item, tags: action === TagAction.ADD ? [] : [tag] } };
        const list = { results: { ...initialList.results, items: [{ ...item, tags: [{ id: 7, name: "Keep" }] }] } };
        queryClient.setQueryData(detailsKey, details as never);
        queryClient.setQueryData(queryKey, list as never);
        server.editTag.mockResolvedValueOnce({ tag, tagNames: [tag] });

        await useEditTagMutation(MediaType.SERIES, 1).mutateAsync({ tag, action });

        expect((queryClient.getQueryData(detailsKey) as typeof details | undefined)?.userMedia.tags).toEqual(action === TagAction.ADD ? [tag] : []);
        expect(queryClient.getQueryData(orpc.userMedia.getTagNames.queryKey({ input: { mediaType: MediaType.SERIES } }))).toEqual([tag]);
        expect((queryClient.getQueryData(queryKey) as typeof list | undefined)?.results.items[0].tags).toEqual([{ id: 7, name: "Keep" }]);
        expect(fetchList).not.toHaveBeenCalled();
        await closeDialog();
        expect(fetchList).toHaveBeenCalledTimes(1);
    });

    it("updates custom cover and notification preferences in details and cached lists", async () => {
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        const details = { media: {}, userMedia: { ...item, releaseNotificationsEnabled: true } };
        queryClient.setQueryData(detailsKey, details as never);
        server.cover.mockResolvedValueOnce({ mediaId: 1, customCover: "new-cover.jpg" });
        server.notifications.mockResolvedValueOnce(undefined);

        await useUpdateCustomCoverMutation(MediaType.SERIES, 1)
            .mutateAsync({ mediaType: MediaType.SERIES, mediaId: 1, imageUrl: "https://example.com/cover.jpg" });
        await useUpdateUserMediaNotificationsMutation(MediaType.SERIES, 1)
            .mutateAsync({ mediaType: MediaType.SERIES, mediaId: 1, releaseNotificationsEnabled: false });

        expect((queryClient.getQueryData(detailsKey) as typeof details | undefined)?.userMedia)
            .toMatchObject({ customCover: "new-cover.jpg", releaseNotificationsEnabled: false });
        const listItem = (queryClient.getQueryData(queryKey) as typeof initialList | undefined)?.results.items[0];
        expect(listItem).toMatchObject({ customCover: "new-cover.jpg" });
        expect(listItem).not.toHaveProperty("releaseNotificationsEnabled");
        expect(fetchList).not.toHaveBeenCalled();
    });
});


describe("editor refresh decisions", () => {
    it("does not refresh an untouched editor or call its completion callback", async () => {
        const onEdited = vi.fn().mockResolvedValue(undefined);
        await closeDialog(onEdited);
        expect(fetchList).not.toHaveBeenCalled();
        expect(onEdited).not.toHaveBeenCalled();
    });

    it("does not refresh after a failed save", async () => {
        server.update.mockRejectedValueOnce(new Error("Save failed"));
        await expect(useUpdateUserMediaMutation(MediaType.SERIES, 1)
            .mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } })).rejects.toThrow("Save failed");
        expect(server.capture).not.toHaveBeenCalled();
        await closeDialog();
        expect(fetchList).not.toHaveBeenCalled();
    });

    it("does not refresh or invalidate after a cancelled correction", async () => {
        const summaryKey = orpc.profile.getSummary.queryKey({ input: { username: "alice" } });
        queryClient.setQueryData(summaryKey, { average: 4 } as never);
        server.update.mockResolvedValueOnce({ kind: "correction-required", preview: { version: "a".repeat(64) } });
        server.correction.mockResolvedValueOnce(null);
        await useUpdateUserMediaMutation(MediaType.SERIES, 1)
            .mutateAsync({ payload: { type: UpdateType.TV, currentEpisode: 3 } });
        expect(server.capture).not.toHaveBeenCalled();
        expect(queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(false);
        await closeDialog();
        expect(fetchList).not.toHaveBeenCalled();
    });
});


describe("media edit analytics", () => {
    it.each([undefined, "details", "list_dialog"] as const)("records the successful edit source %s", async source => {
        server.update.mockResolvedValueOnce({ kind: "saved", userMedia: { ...item, rating: 8 } });
        await useUpdateUserMediaMutation(MediaType.SERIES, 1, { source })
            .mutateAsync({ payload: { type: UpdateType.RATING, rating: 8 } });
        expect(server.capture).toHaveBeenCalledExactlyOnceWith("media_updated", {
            media_type: MediaType.SERIES, source: source ?? "details",
        });
    });
});


describe("authoritative editor caches", () => {
    it.each([
        { type: UpdateType.RATING, seasonRating: { season: 1, rating: 8.5 } },
        { type: UpdateType.RATING, rating: 8.5 },
        { type: UpdateType.REDO, seasonRedos: [{ season: 1, redo: 2 }] },
        { type: UpdateType.STATUS, status: Status.PLANNED },
    ])("applies saved seasons and history without a follow-up request ($type)", async payload => {
        const seasonsKey = orpc.userMedia.getTvSeasons.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1, userId: 1 } });
        const historyKey = orpc.userMedia.getHistory.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        const otherUserKey = orpc.userMedia.getTvSeasons.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1, userId: 2 } });
        const oldSeasons = [{ season: 1, rating: 2.5, redo: 0, episodes: 8 }];
        const savedSeasons = [{ season: 1, rating: 8.5, redo: 2, episodes: 8 }];
        const history = [{ id: 7 }];
        for (const key of [seasonsKey, otherUserKey]) queryClient.setQueryData(key, oldSeasons as never);
        queryClient.setQueryData(historyKey, [] as never);
        const fetchSeasons = vi.fn();
        const fetchHistory = vi.fn();
        const stopSeasons = new QueryObserver(queryClient, { queryKey: seasonsKey, queryFn: fetchSeasons }).subscribe(() => {});
        const stopHistory = new QueryObserver(queryClient, { queryKey: historyKey, queryFn: fetchHistory }).subscribe(() => {});
        try {
            server.update.mockResolvedValueOnce({ kind: "saved", userMedia: item, seasons: savedSeasons, history });
            await useUpdateUserMediaMutation(MediaType.SERIES, 1).mutateAsync({ payload });
            expect(queryClient.getQueryData(seasonsKey)).toEqual(savedSeasons);
            expect(queryClient.getQueryData(historyKey)).toEqual(history);
            expect(queryClient.getQueryData(otherUserKey)).toEqual(oldSeasons);
            expect(fetchSeasons).not.toHaveBeenCalled();
            expect(fetchHistory).not.toHaveBeenCalled();
        }
        finally { stopSeasons(); stopHistory(); }
    });

    it("cancels an older season read before applying a confirmed save", async () => {
        const key = orpc.userMedia.getTvSeasons.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1, userId: 1 } });
        const before = [{ season: 1, rating: 2.5, redo: 0, episodes: 8 }];
        const after = [{ ...before[0], rating: 8.5 }];
        const oldRead = Promise.withResolvers<typeof before>();
        queryClient.setQueryData(key, before as never);
        const stop = new QueryObserver(queryClient, { queryKey: key, queryFn: () => oldRead.promise }).subscribe(() => {});
        const fetching = queryClient.refetchQueries({ queryKey: key });
        try {
            server.update.mockResolvedValueOnce({ kind: "saved", userMedia: item, seasons: after, history: [] });
            await useUpdateUserMediaMutation(MediaType.SERIES, 1)
                .mutateAsync({ payload: { type: UpdateType.RATING, seasonRating: { season: 1, rating: 8.5 } } });
            oldRead.resolve(before);
            await fetching;
            expect(queryClient.getQueryData(key)).toEqual(after);
        }
        finally { oldRead.resolve(before); stop(); }
    });

    it("finishes a tag edit without refetching the editor or unrelated active queries", async () => {
        const namesKey = orpc.userMedia.getTagNames.queryKey({ input: { mediaType: MediaType.SERIES } });
        const listFiltersKey = orpc.lists.getFilters.queryKey({ input: { mediaType: MediaType.SERIES, username: "alice" } });
        const detailsKey = orpc.media.getDetails.queryKey({ input: { mediaType: MediaType.SERIES, mediaId: 1 } });
        const tag = { name: "Favorites" };
        queryClient.setQueryData(namesKey, [tag] as never);
        queryClient.setQueryData(listFiltersKey, { activityYears: [], mediaFilters: { series: { tags: [tag] } } } as never);
        queryClient.setQueryData(detailsKey, { media: {}, userMedia: { ...item, tags: [tag] } } as never);
        const fetchNames = vi.fn();
        const fetchFilters = vi.fn();
        const stopNames = new QueryObserver(queryClient, { queryKey: namesKey, queryFn: fetchNames }).subscribe(() => {});
        const stopFilters = new QueryObserver(queryClient, { queryKey: listFiltersKey, queryFn: fetchFilters }).subscribe(() => {});
        try {
            server.editTag.mockResolvedValueOnce({ tagNames: [tag] });
            await useEditTagMutation(MediaType.SERIES, 1).mutateAsync({ tag, action: TagAction.DELETE_ONE });
            expect(queryClient.getQueryData(namesKey)).toEqual([tag]);
            expect((queryClient.getQueryData(detailsKey) as { userMedia: { tags: unknown[] } } | undefined)?.userMedia.tags).toEqual([]);
            expect(queryClient.getQueryState(listFiltersKey)?.isInvalidated).toBe(true);
            expect(fetchNames).not.toHaveBeenCalled();
            expect(fetchFilters).not.toHaveBeenCalled();
        }
        finally { stopNames(); stopFilters(); }
    });
});
