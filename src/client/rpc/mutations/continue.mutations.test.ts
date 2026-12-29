import {afterEach, beforeEach, describe, expect, it, vi} from "bun:test";
import {MutationObserver, type QueryClient, QueryObserver} from "@tanstack/react-query";
import {MediaType, Status, UpdateType} from "@/shared/utils/enums";
import {orpc} from "@/client/rpc/client";
import type {ContinueItem} from "@/client/rpc/types";
import {createAppQueryClient} from "@/client/rpc/query-client";
import {useContinueMediaMutation} from "./continue.mutations";


const mocks = vi.hoisted(() => ({ capture: vi.fn(), save: vi.fn(), toast: vi.fn(), navigate: vi.fn() }));
vi.mock("@/client/utils/analytics", () => ({ captureEvent: mocks.capture }));
let queryClient: QueryClient;

vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...await importOriginal<typeof import("@tanstack/react-query")>(),
    useQueryClient: () => queryClient,
    useMutation: (options: ConstructorParameters<typeof MutationObserver>[1]) => {
        const observer = new MutationObserver(queryClient, options);
        return { mutateAsync: observer.mutate.bind(observer) };
    },
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...await importOriginal<typeof import("@tanstack/react-router")>(),
    useNavigate: () => mocks.navigate,
}));
vi.mock("@/client/hooks/use-auth", () => ({ useAuth: () => ({ currentUser: { name: "alice" } }) }));
vi.mock("@/client/components/ui/toast", () => ({ toast: { add: mocks.toast } }));
vi.mock("@/client/utils/achievement-toasts", () => ({
    maybeTriggerNightOwl: vi.fn(),
    enqueueAchievementToasts: vi.fn(),
    invalidateAchievementQueries: vi.fn(),
}));
vi.mock("@orpc/client", async (importOriginal) => ({
    ...await importOriginal<typeof import("@orpc/client")>(),
    createORPCClient: () => ({
        auth: { getCurrentUser: vi.fn() },
        lists: { continueMedia: mocks.save, getContinue: vi.fn() },
        profile: { get: vi.fn(), getRecentFeed: vi.fn() },
    }),
}));

const item = {
    mediaType: MediaType.MANGA, mediaId: 1, mediaName: "Manga", status: Status.IN_PROGRESS, currentChapter: 7, chapters: 100,
} as ContinueItem;
const initial = { mediaTypes: [MediaType.MANGA], items: [item], counts: { [MediaType.MANGA]: 1 },
    pagination: { page: 1, perPage: 12, totalItems: 1, totalPages: 1 } };
const queryKey = orpc.lists.getContinue.queryKey({ input: { username: "alice" } });
const profileKey = orpc.profile.get.queryKey({ input: { username: "alice" } });
const authOptions = orpc.auth.getCurrentUser.queryOptions();

beforeEach(() => {
    vi.clearAllMocks();
    queryClient = createAppQueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    queryClient.setQueryData(queryKey, initial);
    queryClient.setQueryData(profileKey, { expensive: true } as never);
    queryClient.getQueryCache().build(queryClient, authOptions).setData({ id: 1, name: "alice" } as never);
});
afterEach(() => queryClient.clear());

describe("Continue quick updates", () => {

    it("keeps the current sorted page until navigation after a progress update", async () => {
        const options = orpc.lists.getContinue.queryOptions({ input: { username: "alice", sorting: "modified_oldest", page: 2 } });
        const refresh = vi.fn().mockResolvedValue({ ...initial, items: [] });
        queryClient.setQueryData(options.queryKey, initial);
        const observer = new QueryObserver(queryClient, { queryKey: options.queryKey, queryFn: refresh });
        const unsubscribe = observer.subscribe(() => {});

        try {
            const updatedItem = { ...item, currentChapter: 8 };
            mocks.save.mockResolvedValueOnce({ item: updatedItem, completed: false });
            await useContinueMediaMutation(item).mutateAsync();
            expect(refresh).not.toHaveBeenCalled();
            expect(queryClient.getQueryData(options.queryKey)?.items).toEqual([updatedItem]);
            expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(true);

            await queryClient.query({ ...options, queryFn: refresh, staleTime: Infinity });
            expect(refresh).toHaveBeenCalledOnce();
            expect(queryClient.getQueryData(options.queryKey)?.items).toEqual([]);
        }
        finally {
            unsubscribe();
        }
    });

    it("allows the next save while the feed is still loading and ignores an older Continue response", async () => {
        const oldFeed = [{ id: 1, userId: 1, mediaId: 1, mediaName: "Manga", mediaType: MediaType.MANGA, updateType: UpdateType.CHAPTER, payload: { old_value: 6, new_value: 7 }, timestamp: "2026-01-01" }];
        const updatedFeed = [{ id: 1, userId: 1, mediaId: 1, mediaName: "Manga", mediaType: MediaType.MANGA, updateType: UpdateType.CHAPTER, payload: { old_value: 7, new_value: 9 }, timestamp: "2026-01-02" }];
        const staleContinue = Promise.withResolvers<typeof initial>();
        const slowFeed = Promise.withResolvers<typeof updatedFeed>();
        const feedKey = orpc.profile.getRecentFeed.queryKey({ input: { username: "alice" } });
        queryClient.setQueryData(feedKey, oldFeed);
        const observer = new QueryObserver(queryClient, { queryKey: feedKey, queryFn: () => slowFeed.promise });
        const unsubscribe = observer.subscribe(() => {});
        const profileFetch = vi.fn().mockResolvedValue({ expensive: false });
        const stopProfile = new QueryObserver(queryClient, { queryKey: profileKey, queryFn: profileFetch }).subscribe(() => {});
        const staleFetch = queryClient.query({ queryKey, queryFn: () => staleContinue.promise, staleTime: 0 }).catch(() => {});
        const mutation = useContinueMediaMutation(item);

        try {
            for (const currentChapter of [8, 9]) {
                const updatedItem = { ...item, currentChapter };
                mocks.save.mockResolvedValueOnce({ item: updatedItem, completed: false });
                await mutation.mutateAsync();
                expect(queryClient.getQueryData(queryKey)).toEqual({ ...initial, items: [updatedItem] });
                expect(queryClient.getQueryState(feedKey)?.fetchStatus).toBe("fetching");
            }

            expect(mocks.capture).toHaveBeenCalledTimes(2);
            expect(mocks.capture).toHaveBeenLastCalledWith("media_updated", { media_type: MediaType.MANGA, source: "continue" });
            expect(mocks.save).toHaveBeenCalledTimes(2);
            expect(mocks.save).toHaveBeenLastCalledWith({ mediaType: MediaType.MANGA, mediaId: 1 });
            expect(profileFetch).not.toHaveBeenCalled();
            expect(queryClient.getQueryState(profileKey)?.isInvalidated).toBe(true);
            expect(queryClient.getQueryState(authOptions.queryKey)?.isInvalidated).toBe(false);
            expect(mocks.toast).not.toHaveBeenCalled();

            staleContinue.resolve(initial);
            await staleFetch;
            expect(queryClient.getQueryData(queryKey)?.items[0]).toMatchObject({ currentChapter: 9 });
            slowFeed.resolve(updatedFeed);
            await vi.waitFor(() => expect(queryClient.getQueryData(feedKey)).toEqual(updatedFeed));
        }
        finally {
            stopProfile();
            unsubscribe();
        }
    });

    it("removes a completed card and offers its details without changing another user's preview", async () => {
        const bobKey = orpc.lists.getContinue.queryKey({ input: { username: "bob" } });
        queryClient.setQueryData(bobKey, initial);
        mocks.save.mockResolvedValueOnce({ item: null, completed: true });
        await useContinueMediaMutation(item).mutateAsync();

        expect(queryClient.getQueryData(queryKey)?.items).toEqual([]);
        expect(queryClient.getQueryData(bobKey)).toEqual(initial);
        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Marked completed", description: "Manga" }));
        mocks.toast.mock.calls[0][0].actionProps.onClick();
        expect(mocks.navigate).toHaveBeenCalledWith({ to: "/details/$mediaType/$mediaId", params: { mediaType: MediaType.MANGA, mediaId: 1 } });
    });

    it("keeps ready titles on the current page while refilling the preview and removing them from active views", async () => {
        const pageKey = orpc.lists.getContinue.queryKey({ input: { username: "alice", activeTab: MediaType.MANGA, page: 2 } });
        const previewKey = orpc.lists.getContinue.queryKey({ input: { username: "alice", preview: true } });
        const activeKey = orpc.lists.getContinue.queryKey({ input: { username: "alice", progress: "active" } });
        queryClient.setQueryData(pageKey, initial);
        queryClient.setQueryData(previewKey, initial);
        queryClient.setQueryData(activeKey, initial);
        const nextItem = { ...item, mediaId: 2 };
        const refreshPage = vi.fn().mockResolvedValue({ ...initial, items: [] });
        const refreshPreview = vi.fn().mockResolvedValue({ ...initial, items: [nextItem] });
        const pageObserver = new QueryObserver(queryClient, { queryKey: pageKey, queryFn: refreshPage });
        const previewObserver = new QueryObserver(queryClient, { queryKey: previewKey, queryFn: refreshPreview });
        const unsubscribePage = pageObserver.subscribe(() => {});
        const unsubscribePreview = previewObserver.subscribe(() => {});

        try {
            const updatedItem = { ...item, currentChapter: 100 };
            mocks.save.mockResolvedValueOnce({ item: updatedItem, completed: false });
            await useContinueMediaMutation(item).mutateAsync();
            await vi.waitFor(() => expect(refreshPreview).toHaveBeenCalledOnce());
            expect(refreshPage).not.toHaveBeenCalled();
            expect(queryClient.getQueryData(pageKey)?.items).toEqual([updatedItem]);
            expect(queryClient.getQueryData(previewKey)?.items).toEqual([nextItem]);
            expect(queryClient.getQueryData(activeKey)?.items).toEqual([]);
            expect(queryClient.getQueryState(pageKey)?.isInvalidated).toBe(true);
            expect(queryClient.getQueryState(activeKey)?.isInvalidated).toBe(true);
        }
        finally {
            unsubscribePage();
            unsubscribePreview();
        }
    });

    it("preserves saved progress when the request fails", async () => {
        mocks.save.mockRejectedValueOnce(new Error("Save failed"));
        await expect(useContinueMediaMutation(item).mutateAsync()).rejects.toThrow("Save failed");
        expect(mocks.capture).not.toHaveBeenCalled();
        expect(queryClient.getQueryData(queryKey)).toEqual(initial);
        expect(queryClient.getQueryState(profileKey)?.isInvalidated).toBe(false);
        expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Save failed", type: "error" }));
    });
});

it("identifies a pending quick update by its title", async () => {
    const save = Promise.withResolvers<{ item: ContinueItem; completed: boolean }>();
    mocks.save.mockReturnValueOnce(save.promise);
    const saving = useContinueMediaMutation(item).mutateAsync();
    try {
        await vi.waitFor(() => expect(mocks.save).toHaveBeenCalled());
        expect(queryClient.isMutating({ mutationKey: ["userMediaEdit", item.mediaType, item.mediaId] })).toBe(1);
        expect(queryClient.isMutating({ mutationKey: ["userMediaEdit", item.mediaType, item.mediaId + 1] })).toBe(0);
    }
    finally {
        save.resolve({ item, completed: false });
        await saving;
    }
});
