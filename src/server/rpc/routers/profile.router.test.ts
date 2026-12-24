import {beforeEach, describe, expect, it, vi} from "vitest";
import {call} from "@orpc/server";
import {MCP_READ_SCOPE} from "@/server/mcp/config";
import {MediaType, PrivacyType, RoleType} from "@/shared/utils/enums";


const mocks = vi.hoisted(() => ({
    getSession: vi.fn(),
    updateUserLastSeen: vi.fn(),
    getUserByUsername: vi.fn(),
    decideProfile: vi.fn(),
    getCollections: vi.fn(),
    getPinned: vi.fn(),
    getSummaries: vi.fn(),
    setPin: vi.fn(),
}));

const targetUser = {
    id: 10,
    name: "profile-owner",
    privacy: PrivacyType.PUBLIC,
    userMediaSettings: [
        { mediaType: MediaType.MOVIES, active: true },
        { mediaType: MediaType.MANGA, active: false },
    ],
};

vi.mock("@/server/core/auth/auth", () => ({
    auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/server/core/logger", () => ({
    logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/server/core/container", () => ({
    getContainer: async () => ({
        cacheManager: {},
        services: {
            account: {
                getUserByUsername: mocks.getUserByUsername,
                updateUserLastSeen: mocks.updateUserLastSeen,
            },
            authorization: { decideProfile: mocks.decideProfile },
            collections: { getUserCollections: mocks.getCollections },
        },
    }),
}));
vi.mock("@/server/domain/profile/profile-pins.repository", () => ({ profilePinsRepository: { set: mocks.setPin } }));
vi.mock("@/server/domain/dynamic-lists/dynamic-lists.repository", () => ({ dynamicListsRepository: { getPinned: mocks.getPinned } }));
vi.mock("@/server/domain/dynamic-lists/dynamic-lists.queries", () => ({ getDynamicListSummaries: mocks.getSummaries }));


const { profileRouter } = await import("@/server/rpc/routers/profile.router");


beforeEach(() => {
    vi.resetAllMocks();
    mocks.updateUserLastSeen.mockResolvedValue(undefined);
    mocks.getSession.mockResolvedValue({
        user: { id: "20", name: "viewer", role: RoleType.USER, ratingSystem: "score" },
    });
    mocks.getUserByUsername.mockResolvedValue(targetUser);
    mocks.decideProfile.mockResolvedValue({ allowed: true });
    mocks.getCollections.mockResolvedValue([]);
    mocks.getPinned.mockReturnValue([]);
    mocks.getSummaries.mockReturnValue(new Map());
});


describe("profile pins endpoints", () => {
    it("loads pins for an existing username containing spaces and emoji", async () => {
        await expect(call(profileRouter.getPins, { username: "k 🍿" }, { context: { reqHeaders: new Headers() } })).resolves.toEqual({
            activeMediaTypes: [MediaType.MOVIES],
            items: [],
        });
        expect(mocks.getCollections).toHaveBeenCalledWith(10, { kind: "user", id: 20, role: RoleType.USER }, undefined, true);
        expect(mocks.getPinned).toHaveBeenCalledWith(10);
    });

    it("loads accessible pinned collections and dynamic counts for the authorized profile, in their shared order", async () => {
        const view = { id: 1, profilePosition: 3, spec: { version: 1, title: "Dynamic", mediaTypes: "all", filters: {}, sort: { field: "addedAt", direction: "asc" }, display: "grid" } };
        const collection = { id: 2, title: "Public collection", privacy: PrivacyType.PUBLIC, profilePosition: 1, itemsCount: 2, previews: [] };
        const preview = { total: 3 };
        mocks.getCollections.mockResolvedValue([collection]);
        mocks.getPinned.mockReturnValue([view]);
        mocks.getSummaries.mockReturnValue(new Map([[view.id, preview]]));

        await expect(call(profileRouter.getPins, { username: "profile-owner" }, { context: { reqHeaders: new Headers() } })).resolves.toEqual({
            activeMediaTypes: [MediaType.MOVIES],
            items: [{ kind: "collection", position: 1, collection }, { kind: "dynamic", position: 3, view, preview }],
        });
        expect(mocks.getCollections).toHaveBeenCalledWith(10, { kind: "user", id: 20, role: RoleType.USER }, undefined, true);
        expect(mocks.getPinned).toHaveBeenCalledWith(10);
        expect(mocks.getSummaries).toHaveBeenCalledWith(10, [view], { includeCovers: false });
    });

    it("keeps profile shortcuts unavailable through MCP context before reading any pins or summaries", async () => {
        const mcpAccess = { userId: 20, role: RoleType.USER, username: "assistant", scopes: new Set([MCP_READ_SCOPE]) };

        await expect(call(profileRouter.getPins, { username: "profile-owner" }, { context: { mcpAccess } }))
            .rejects.toThrow("available on the website");
        expect(mocks.getCollections).not.toHaveBeenCalled();
        expect(mocks.getPinned).not.toHaveBeenCalled();
        expect(mocks.getSummaries).not.toHaveBeenCalled();
    });

    it("pins as the authenticated user and rejects forged owner fields", async () => {
        await call(profileRouter.setPin, { kind: "collection", id: 1, pinned: true }, { context: { reqHeaders: new Headers() } });
        expect(mocks.setPin).toHaveBeenCalledWith(20, { kind: "collection", id: 1 }, true);
        await expect(call(profileRouter.setPin, { kind: "dynamic", id: 2, pinned: true, userId: 10 } as never, { context: { reqHeaders: new Headers() } }))
            .rejects.toThrow();
        expect(mocks.setPin).toHaveBeenCalledTimes(1);
    });
});
