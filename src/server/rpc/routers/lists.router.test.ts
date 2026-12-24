import {beforeEach, describe, expect, it, vi} from "vitest";
import {call} from "@orpc/server";
import type {McpAccess} from "@/server/mcp/tool-context";
import {MCP_READ_SCOPE} from "@/server/mcp/config";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";
import type {SocialService} from "@/server/domain/social/social.service";
import {AuthorizationService} from "@/server/authorization/authorization.service";
import {MediaType, PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";


const mocks = vi.hoisted(() => ({
    sessionUser: undefined as { id: number; role: RoleType } | undefined,
    owner: {
        id: 10,
        name: "list-owner",
        privacy: "public" as PrivacyType,
        userMediaSettings: [] as { mediaType: MediaType; active: boolean; totalEntries: number }[],
    },
    getContainer: vi.fn(),
    getSession: vi.fn(),
    updateUserLastSeen: vi.fn(),
    getUserByUsername: vi.fn(),
    getAllViews: vi.fn(),
    getSummaries: vi.fn(),
    getSummary: vi.fn(),
    getCollections: vi.fn(),
    getFollowingStatus: vi.fn(),
}));

vi.mock("@/server/core/auth/auth", () => ({
    auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/server/core/logger", () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/server/core/container", () => ({ getContainer: mocks.getContainer }));
vi.mock("@/server/domain/dynamic-lists/dynamic-lists.repository", () => ({
    dynamicListsRepository: { getAll: mocks.getAllViews },
}));
vi.mock("@/server/domain/dynamic-lists/dynamic-lists.queries", () => ({
    searchDynamicListFilters: vi.fn(),
    getDynamicListSummaries: (userId: number, views: { id: number; spec: DynamicListSpec }[], options: { includeCovers?: boolean } = {}) => {
        mocks.getSummaries(userId, views, options);
        return new Map(views.map(view => {
            const summary = mocks.getSummary(userId, view.spec);
            return [view.id, options.includeCovers === false ? { ...summary, covers: [] } : summary];
        }));
    },
}));


const { listsRouter } = await import("@/server/rpc/routers/lists.router");

const view = {
    id: 30,
    profilePosition: null,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    spec: {
        version: 2, title: "Weekend plans", mediaTypes: "all", filters: {},
        sort: { field: "addedAt", direction: "asc" }, display: "grid",
    } satisfies DynamicListSpec,
};
const preview = { total: 7, mediaTypes: [MediaType.MOVIES, MediaType.BOOKS], covers: [] };
const collectionResults = { items: [], total: 0, page: 1, pages: 0, perPage: 12 };
const browserContext = () => ({ reqHeaders: new Headers() });


beforeEach(() => {
    vi.resetAllMocks();
    mocks.sessionUser = undefined;
    mocks.owner = {
        id: 10,
        name: "list-owner",
        privacy: PrivacyType.PUBLIC,
        userMediaSettings: [
            { mediaType: MediaType.MOVIES, active: true, totalEntries: 3 },
            { mediaType: MediaType.BOOKS, active: true, totalEntries: 0 },
            { mediaType: MediaType.MANGA, active: false, totalEntries: 42 },
        ],
    };
    mocks.updateUserLastSeen.mockResolvedValue(undefined);
    mocks.getSession.mockImplementation(async () => mocks.sessionUser
        ? { user: { id: String(mocks.sessionUser.id), name: "viewer", role: mocks.sessionUser.role, ratingSystem: "score" } }
        : null,
    );
    mocks.getUserByUsername.mockImplementation(() => mocks.owner);
    mocks.getAllViews.mockReturnValue([view]);
    mocks.getSummary.mockReturnValue(preview);
    mocks.getCollections.mockResolvedValue(collectionResults);
    mocks.getContainer.mockResolvedValue({
        cacheManager: {},
        services: {
            account: { getUserByUsername: mocks.getUserByUsername, updateUserLastSeen: mocks.updateUserLastSeen },
            authorization: new AuthorizationService({ getFollowingStatus: mocks.getFollowingStatus } as unknown as SocialService),
            collections: { getPaginatedUserCollections: mocks.getCollections },
        },
    });
});


describe("lists hub privacy", () => {
    it.each([
        ["public guest", PrivacyType.PUBLIC, undefined, undefined, true],
        ["restricted guest", PrivacyType.RESTRICTED, undefined, undefined, false],
        ["restricted member", PrivacyType.RESTRICTED, { id: 20, role: RoleType.USER }, undefined, true],
        ["private guest", PrivacyType.PRIVATE, undefined, undefined, false],
        ["private non-follower", PrivacyType.PRIVATE, { id: 20, role: RoleType.USER }, undefined, false],
        ["private requested follower", PrivacyType.PRIVATE, { id: 20, role: RoleType.USER }, SocialState.REQUESTED, false],
        ["private accepted follower", PrivacyType.PRIVATE, { id: 20, role: RoleType.USER }, SocialState.ACCEPTED, true],
        ["private owner", PrivacyType.PRIVATE, { id: 10, role: RoleType.USER }, undefined, true],
        ["private administrator", PrivacyType.PRIVATE, { id: 20, role: RoleType.ADMIN }, undefined, true],
        ["private manager", PrivacyType.PRIVATE, { id: 20, role: RoleType.MANAGER }, undefined, false],
    ] as const)("returns only authorized tracking views and collections for %s", async (_label, privacy, currentUser, following, allowed) => {
        mocks.owner.privacy = privacy;
        mocks.sessionUser = currentUser;
        mocks.getFollowingStatus.mockReturnValue(following ? { status: following } : null);

        const result = await call(listsRouter.getViews, { username: "list-owner" }, { context: browserContext() });

        expect(result.canReadTracking).toBe(allowed);
        expect(result.isOwner).toBe(currentUser?.id === 10);
        expect(result.activeMediaTypes).toEqual([MediaType.MOVIES, MediaType.BOOKS]);
        expect(result).toMatchObject({ total: allowed ? 1 : 0, page: 1, pages: allowed ? 1 : 0, perPage: 8 });
        if (allowed) {
            expect(result.presets).toEqual([
                { mediaType: MediaType.MOVIES, totalEntries: 3 },
                { mediaType: MediaType.BOOKS, totalEntries: 0 },
            ]);
            expect(result.views).toEqual([{ ...view, preview }]);
            expect(mocks.getAllViews).toHaveBeenCalledWith(10);
            expect(mocks.getSummary).toHaveBeenCalledWith(10, view.spec);
        }
        else {
            expect(result.presets).toEqual([]);
            expect(result.views).toEqual([]);
            expect(mocks.getAllViews).not.toHaveBeenCalled();
            expect(mocks.getSummary).not.toHaveBeenCalled();
        }

        await expect(call(
            listsRouter.getCollections,
            { username: "list-owner", page: 2, search: "Weekend", mediaType: MediaType.MOVIES },
            { context: browserContext() },
        )).resolves.toEqual(collectionResults);
        expect(mocks.getCollections).toHaveBeenCalledWith(
            10,
            { page: 2, search: "Weekend", mediaType: MediaType.MOVIES },
            currentUser ? { kind: "user", ...currentUser } : { kind: "anonymous" },
            !allowed,
        );
        expect(mocks.getUserByUsername).toHaveBeenCalledWith("list-owner");
    });

    it("loads every saved view from the target owner's library without requiring a profile pin", async () => {
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        const pinned = { ...view, id: 31, profilePosition: 1 };
        mocks.getAllViews.mockReturnValue([view, pinned]);

        await expect(call(listsRouter.getViews, { username: "list-owner" }, { context: browserContext() })).resolves.toMatchObject({
            isOwner: false,
            views: [{ ...view, preview }, { ...pinned, preview }],
        });
        expect(mocks.getAllViews).toHaveBeenCalledWith(10);
        expect(mocks.getSummary).toHaveBeenCalledTimes(2);
    });

    it("filters pinned dynamic lists before pagination and drops them after unpinning", async () => {
        const pinned = { ...view, id: 31, profilePosition: 1 };
        mocks.getAllViews.mockReturnValue([view, pinned]);

        const result = await call(listsRouter.getViews, { username: "list-owner", pinnedOnly: true, dynamicPage: 2 }, { context: browserContext() });

        expect(result).toMatchObject({ total: 1, page: 1, pages: 1, views: [{ ...pinned, preview }] });
        expect(mocks.getSummary).toHaveBeenCalledTimes(1);

        mocks.getAllViews.mockReturnValue([view, { ...pinned, profilePosition: null }]);
        await expect(call(listsRouter.getViews, { username: "list-owner", pinnedOnly: true }, { context: browserContext() }))
            .resolves.toMatchObject({ total: 0, views: [] });
    });

    it("paginates dynamic lists eight at a time and only loads summaries for that page", async () => {
        const views = Array.from({ length: 20 }, (_, index) => ({ ...view, id: 30 + index }));
        mocks.getAllViews.mockReturnValue(views);

        const result = await call(listsRouter.getViews, { username: "list-owner", dynamicPage: 2 }, { context: browserContext() });

        expect(result).toMatchObject({ total: 20, page: 2, pages: 3, perPage: 8 });
        expect(result.views.map(({ id }) => id)).toEqual(views.slice(8, 16).map(({ id }) => id));
        expect(mocks.getSummary).toHaveBeenCalledTimes(8);
    });

    it("filters titles and actual matching media types before calculating pagination", async () => {
        const gamesView = { ...view, id: 31, spec: { ...view.spec, title: "Weekend games" } };
        const otherView = { ...view, id: 32, spec: { ...view.spec, title: "Other movies" } };
        mocks.getAllViews.mockReturnValue([view, gamesView, otherView]);
        mocks.getSummary.mockImplementation((_userId, spec: typeof view.spec) => ({
            ...preview,
            mediaTypes: spec.title === gamesView.spec.title ? [MediaType.GAMES] : [MediaType.MOVIES],
        }));

        const result = await call(listsRouter.getViews, {
            username: "list-owner", search: " WEEKEND ", mediaType: MediaType.MOVIES, dynamicPage: 4,
        }, { context: browserContext() });

        expect(result).toMatchObject({ total: 1, page: 1, pages: 1, perPage: 8 });
        expect(result.views.map(({ id }) => id)).toEqual([view.id]);
        expect(mocks.getSummary).toHaveBeenCalledTimes(2);
        expect(mocks.getSummary).not.toHaveBeenCalledWith(10, otherView.spec);
    });

    it("loads covers only for the visible page after filtering a large directory by actual matching media", async () => {
        const views = Array.from({ length: 24 }, (_, index) => ({
            ...view, id: 30 + index, spec: { ...view.spec, title: `List ${index}` },
        }));
        const covers = [{ mediaType: MediaType.MOVIES, mediaId: 1, title: "Cover", imageCover: "/cover.jpg" }];
        mocks.getAllViews.mockReturnValue(views);
        mocks.getSummary.mockImplementation((_userId, spec: DynamicListSpec) => ({
            ...preview, covers,
            mediaTypes: Number(spec.title.split(" ")[1]) % 3 === 2 ? [MediaType.GAMES] : [MediaType.MOVIES],
        }));

        const result = await call(listsRouter.getViews, { username: "list-owner", mediaType: MediaType.MOVIES, dynamicPage: 2 }, { context: browserContext() });
        const pageViews = views.filter((_, index) => index % 3 !== 2).slice(8, 16);

        expect(result).toMatchObject({ total: 16, page: 2, pages: 2, perPage: 8 });
        expect(result.views.map(({ id }) => id)).toEqual(pageViews.map(({ id }) => id));
        expect(result.views.map(({ preview }) => preview.covers)).toEqual(pageViews.map(() => covers));
        expect(mocks.getSummaries).toHaveBeenCalledTimes(2);
        expect(mocks.getSummaries).toHaveBeenNthCalledWith(1, 10, views, { includeCovers: false });
        expect(mocks.getSummaries).toHaveBeenNthCalledWith(2, 10, pageViews, {});
    });

    it("clamps stale pages to the final remaining page", async () => {
        const views = Array.from({ length: 9 }, (_, index) => ({ ...view, id: 30 + index }));
        mocks.getAllViews.mockReturnValue(views);

        const result = await call(listsRouter.getViews, { username: "list-owner", dynamicPage: 3 }, { context: browserContext() });

        expect(result).toMatchObject({ total: 9, page: 2, pages: 2, perPage: 8 });
        expect(result.views.map(({ id }) => id)).toEqual([38]);
        expect(mocks.getSummary).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["getViews", (context: { mcpAccess: McpAccess }) => call(listsRouter.getViews, { username: "list-owner" }, { context })],
        ["getCollections", (context: { mcpAccess: McpAccess }) => call(listsRouter.getCollections, { username: "list-owner" }, { context })],
    ])("keeps website hub %s unavailable through MCP context", async (_name, invoke) => {
        const mcpAccess: McpAccess = { userId: 20, role: RoleType.USER, username: "assistant-owner", scopes: new Set([MCP_READ_SCOPE]) };

        await expect(invoke({ mcpAccess })).rejects.toThrow("available on the web app");
        expect(mocks.getAllViews).not.toHaveBeenCalled();
        expect(mocks.getSummary).not.toHaveBeenCalled();
        expect(mocks.getCollections).not.toHaveBeenCalled();
    });
});
