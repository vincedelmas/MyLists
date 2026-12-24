import {beforeEach, describe, expect, it, vi} from "vitest";
import {call} from "@orpc/server";
import {AuthorizationService} from "@/server/authorization/authorization.service";
import type {SocialService} from "@/server/domain/social/social.service";
import type {McpAccess} from "@/server/mcp/tool-context";
import {MCP_READ_SCOPE} from "@/server/mcp/config";
import {PrivacyType, RoleType, SocialState} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {DynamicListSpec} from "@/shared/schemas/dynamic-lists.schema";


const mocks = vi.hoisted(() => ({
    sessionUser: undefined as { id: number; role: RoleType } | undefined,
    owner: { id: 10, username: "view-owner", privacy: "public" as PrivacyType },
    getContainer: vi.fn(),
    getSession: vi.fn(),
    updateUserLastSeen: vi.fn(),
    getOwner: vi.fn(),
    getView: vi.fn(),
    getResults: vi.fn(),
    getFilters: vi.fn(),
    getSummary: vi.fn(),
    getEditorFilters: vi.fn(),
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
    dynamicListsRepository: { getOwner: mocks.getOwner, get: mocks.getView },
}));
vi.mock("@/server/domain/dynamic-lists/dynamic-lists.queries", () => ({
    getDynamicListResults: mocks.getResults,
    getDynamicListSummary: mocks.getSummary,
    getDynamicListFilterOptions: mocks.getFilters,
    getDynamicListEditorFilterOptions: mocks.getEditorFilters,
    searchDynamicListFilters: vi.fn(),
}));


const { dynamicListsRouter } = await import("@/server/rpc/routers/dynamic-lists.router");

const view = {
    id: 30, profilePosition: 1 as number | null, createdAt: "2026-01-01", updatedAt: "2026-01-01",
    spec: { version: 2, title: "A shared dynamic list", mediaTypes: "all", filters: {}, sort: { field: "addedAt", direction: "asc" }, display: "grid" } satisfies DynamicListSpec,
};

const browserContext = () => ({ reqHeaders: new Headers() });


beforeEach(() => {
    vi.resetAllMocks();
    mocks.sessionUser = undefined;
    mocks.owner = { id: 10, username: "view-owner", privacy: PrivacyType.PUBLIC };
    view.profilePosition = 1;
    mocks.updateUserLastSeen.mockResolvedValue(undefined);
    mocks.getSession.mockImplementation(async () => mocks.sessionUser
        ? { user: { id: String(mocks.sessionUser.id), name: "viewer", role: mocks.sessionUser.role, ratingSystem: "score" } }
        : null,
    );
    mocks.getOwner.mockImplementation(() => mocks.owner);
    mocks.getView.mockImplementation((userId: number) => {
        if (userId !== mocks.owner.id) throw rpcErrors.BAD_REQUEST({ message: "Dynamic list not found." });
        return view;
    });
    mocks.getResults.mockReturnValue({ items: [], total: 0, page: 1, pages: 0, perPage: 24 });
    mocks.getContainer.mockResolvedValue({
        cacheManager: {},
        services: {
            account: { updateUserLastSeen: mocks.updateUserLastSeen },
            authorization: new AuthorizationService({ getFollowingStatus: mocks.getFollowingStatus } as unknown as SocialService),
        },
    });
});


describe("canonical dynamic list access", () => {
    it("allows owners to open an unpinned view on a private profile", async () => {
        mocks.sessionUser = { id: 10, role: RoleType.USER };
        mocks.owner.privacy = PrivacyType.PRIVATE;
        view.profilePosition = null;
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() })).resolves.toMatchObject({
            view, isOwner: true, owner: { username: "view-owner" },
        });
        expect(mocks.getResults).toHaveBeenCalledWith(10, view.spec, { page: 1, filters: undefined, viewerId: 10 });
    });

    it("authorizes lazy facet options and passes the actual visitor for common-media filtering", async () => {
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        mocks.owner.privacy = PrivacyType.PRIVATE;
        mocks.getFollowingStatus.mockReturnValue({ status: SocialState.ACCEPTED });
        const filters = { hideCommon: true, mediaFilters: { movies: { actors: ["Actor"] } } };
        await call(dynamicListsRouter.get, { id: 30, filters }, { context: browserContext() });
        expect(mocks.getResults).toHaveBeenCalledWith(10, view.spec, {
            page: 1, filters, viewerId: 20,
        });
        await call(dynamicListsRouter.getFilters, { id: 30 }, { context: browserContext() });
        expect(mocks.getFilters).toHaveBeenCalledWith(10, view.spec);
        mocks.getFollowingStatus.mockReturnValue(null);
        await expect(call(dynamicListsRouter.getFilters, { id: 30 }, { context: browserContext() }))
            .rejects.toMatchObject({ code: "PROFILE_ACCESS_DENIED", data: { visibility: "private" } });
        expect(mocks.getFilters).toHaveBeenCalledTimes(1);
    });

    it("loads editor records for their owner and hides even pinned records from other users", async () => {
        mocks.sessionUser = { id: 10, role: RoleType.USER };
        await expect(call(dynamicListsRouter.getEditor, { id: 30 }, { context: browserContext() })).resolves.toEqual(view);
        expect(mocks.getView).toHaveBeenCalledWith(10, 30);
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        await expect(call(dynamicListsRouter.getEditor, { id: 30 }, { context: browserContext() })).rejects.toThrow("Dynamic list not found");
        expect(mocks.getView).toHaveBeenLastCalledWith(20, 30);
        expect(mocks.getResults).not.toHaveBeenCalled();
    });

    it("loads editor options for the authenticated owner and rejects forged ownership", async () => {
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        mocks.getEditorFilters.mockReturnValue({ genres: ["Drama"], tags: ["cozy"] });
        await expect(call(dynamicListsRouter.getEditorFilters, { mediaTypes: "all" }, { context: browserContext() }))
            .resolves.toEqual({ genres: ["Drama"], tags: ["cozy"] });
        expect(mocks.getEditorFilters).toHaveBeenCalledWith(20, "all");
        await expect(call(dynamicListsRouter.getEditorFilters, { mediaTypes: "all", userId: 10 } as never, { context: browserContext() }))
            .rejects.toThrow();
        expect(mocks.getEditorFilters).toHaveBeenCalledTimes(1);
    });

    it("previews summary covers for the authenticated owner without loading full personal rows", async () => {
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        const preview = { total: 0, mediaTypes: [], covers: [] };
        mocks.getSummary.mockReturnValue(preview);
        await expect(call(dynamicListsRouter.previewSummary, view.spec, { context: browserContext() })).resolves.toEqual(preview);
        expect(mocks.getSummary).toHaveBeenCalledWith(20, view.spec);
        expect(mocks.getResults).not.toHaveBeenCalled();
        await expect(call(dynamicListsRouter.previewSummary, { ...view.spec, userId: 10 } as never, { context: browserContext() }))
            .rejects.toThrow();
        expect(mocks.getSummary).toHaveBeenCalledTimes(1);
    });

    it.each([null, 1])("lets anonymous visitors read a public view with pin position %s from the owner's lists", async profilePosition => {
        view.profilePosition = profilePosition;
        await expect(call(dynamicListsRouter.get, { id: 30, page: 2 }, { context: browserContext() })).resolves.toMatchObject({
            view, isOwner: false, owner: { username: "view-owner" },
        });
        expect(mocks.getView).toHaveBeenCalledWith(10, 30);
        expect(mocks.getResults).toHaveBeenCalledWith(10, view.spec, { page: 2, filters: undefined, viewerId: undefined });
    });

    it.each([null, 1])("requires sign-in for restricted profile views with pin position %s", async profilePosition => {
        view.profilePosition = profilePosition;
        mocks.owner.privacy = PrivacyType.RESTRICTED;
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() }))
            .rejects.toMatchObject({ code: "PROFILE_ACCESS_DENIED", data: { visibility: "restricted" } });
        expect(mocks.getView).not.toHaveBeenCalled();
        expect(mocks.getResults).not.toHaveBeenCalled();
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() })).resolves.toMatchObject({ isOwner: false });
    });

    it.each([null, 1])("permits only accepted followers to read private views with pin position %s", async profilePosition => {
        view.profilePosition = profilePosition;
        mocks.owner.privacy = PrivacyType.PRIVATE;
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() }))
            .rejects.toMatchObject({ code: "PROFILE_ACCESS_DENIED", data: { visibility: "private" } });
        expect(mocks.getView).not.toHaveBeenCalled();
        expect(mocks.getResults).not.toHaveBeenCalled();
        mocks.sessionUser = { id: 20, role: RoleType.USER };
        for (const status of [undefined, SocialState.REQUESTED]) {
            mocks.getFollowingStatus.mockReturnValue(status ? { status } : null);
            await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() }))
                .rejects.toMatchObject({ code: "PROFILE_ACCESS_DENIED", data: { visibility: "private" } });
            expect(mocks.getView).not.toHaveBeenCalled();
            expect(mocks.getResults).not.toHaveBeenCalled();
        }
        mocks.getFollowingStatus.mockReturnValue({ status: SocialState.ACCEPTED });
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() })).resolves.toMatchObject({ isOwner: false });
        expect(mocks.getFollowingStatus).toHaveBeenCalledWith(20, 10);
    });

    it("lets administrators read unpinned private views through profile authorization", async () => {
        view.profilePosition = null;
        mocks.owner.privacy = PrivacyType.PRIVATE;
        mocks.sessionUser = { id: 20, role: RoleType.ADMIN };
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: browserContext() })).resolves.toMatchObject({ isOwner: false, view });
    });

    it("rejects a forged owner without querying any saved view", async () => {
        await expect(call(dynamicListsRouter.get, { id: 30, userId: 20 } as never, { context: browserContext() })).rejects.toThrow();
        expect(mocks.getOwner).not.toHaveBeenCalled();
        expect(mocks.getView).not.toHaveBeenCalled();
    });

    it("keeps MCP reads scoped to the token user even if a foreign view is pinned and public", async () => {
        mocks.sessionUser = { id: 10, role: RoleType.USER };
        const mcpAccess: McpAccess = { userId: 20, role: RoleType.USER, username: "assistant-owner", scopes: new Set([MCP_READ_SCOPE]) };
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: { mcpAccess } })).rejects.toThrow("Dynamic list not found");
        expect(mocks.getView).toHaveBeenCalledWith(20, 30);
        expect(mocks.getOwner).not.toHaveBeenCalled();
        expect(mocks.getResults).not.toHaveBeenCalled();
        mocks.owner.id = 20;
        view.profilePosition = null;
        await expect(call(dynamicListsRouter.get, { id: 30 }, { context: { mcpAccess } })).resolves.toMatchObject({
            isOwner: true, owner: { username: "assistant-owner" },
        });
        expect(mocks.getResults).toHaveBeenCalledWith(20, view.spec, { page: 1, filters: undefined, viewerId: 20 });
    });
});
