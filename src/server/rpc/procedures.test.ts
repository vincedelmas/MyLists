import {beforeEach, describe, expect, it, vi} from "bun:test";
import {call} from "@orpc/server";
import {mediaTypeSchema, usernameParamSchema} from "@/shared/schemas/common.schema";
import {DenialReason, MediaType, PrivacyType, RoleType} from "@/shared/utils/enums";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/server/mcp/config";
import {
    activeMediaListMiddleware,
    mediaPublicProcedure,
    mediaWriteProcedure,
    profileAuthMiddleware,
    profilePreviewMiddleware,
    publicAuthProcedure,
} from "@/server/rpc/procedures";


const mocks = vi.hoisted(() => ({
    getSession: vi.fn(),
    findByUsername: vi.fn(),
    decideProfile: vi.fn(),
    updateUserLastSeen: vi.fn(),
}));


vi.mock("@/server/domain/account/account.reads", () => ({
    findByUsername: mocks.findByUsername,
}));
vi.mock("@/server/domain/account/account.mutations", () => ({
    updateUserLastSeen: mocks.updateUserLastSeen,
}));
vi.mock("@/server/authorization/authorization.service", () => ({
    decideProfile: mocks.decideProfile,
}));
vi.mock("@/server/core/auth/auth", () => ({
    auth: { api: { getSession: mocks.getSession } },
}));


describe("media authentication across transports", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.updateUserLastSeen.mockResolvedValue(undefined);
        mocks.getSession.mockResolvedValue({ response: null, headers: new Headers() });
    });

    const readProcedure = mediaPublicProcedure.handler(({ context: { currentUser } }) => currentUser ?? null);
    const writeProcedure = mediaWriteProcedure.handler(({ context: { currentUser } }) => currentUser);

    it("preserves browser identity from session cookies and forwards Better Auth Set-Cookie headers", async () => {
        const authHeaders = new Headers({ "set-cookie": "mylists.session_token=refreshed; Path=/; HttpOnly" });
        mocks.getSession.mockResolvedValue({
            headers: authHeaders,
            response: {
                session: { id: "sess-2" },
                user: { id: "2", name: "admin", role: RoleType.ADMIN, ratingSystem: "score" },
            },
        });
        const reqHeaders = new Headers({ cookie: "session=abc" });
        const resHeaders = new Headers();

        await expect(call(readProcedure, undefined, { context: { reqHeaders, resHeaders } })).resolves.toMatchObject({
            id: 2,
            role: RoleType.ADMIN,
            sessionId: "sess-2",
        });
        expect(resHeaders.getSetCookie()).toEqual(["mylists.session_token=refreshed; Path=/; HttpOnly"]);

        await expect(call(writeProcedure, undefined, { context: { reqHeaders } })).resolves.toMatchObject({
            id: 2,
            role: RoleType.ADMIN,
            sessionId: "sess-2",
        });
    });

    it("uses the verified MCP identity instead of a browser cookie and normalizes role to user", async () => {
        mocks.getSession.mockResolvedValue({
            headers: new Headers(),
            response: {
                session: { id: "sess-2" },
                user: { id: "2", name: "admin", role: RoleType.ADMIN, ratingSystem: "score" },
            },
        });
        const reqHeaders = new Headers({ cookie: "session=abc" });
        const mcpAccess = { userId: 1, role: RoleType.ADMIN, username: "owner", scopes: new Set([MCP_READ_SCOPE]) };

        await expect(call(readProcedure, undefined, { context: { reqHeaders, mcpAccess } })).resolves.toEqual({
            id: 1,
            role: RoleType.USER,
        });
        expect(mocks.getSession).not.toHaveBeenCalled();
    });

    it("enforces MCP read and write scopes inside procedures", async () => {
        const noScope = { userId: 1, role: RoleType.USER, username: "owner", scopes: new Set<string>() };
        const readOnly = { userId: 1, role: RoleType.USER, username: "owner", scopes: new Set([MCP_READ_SCOPE]) };
        const readWrite = { userId: 1, role: RoleType.USER, username: "owner", scopes: new Set([MCP_READ_SCOPE, MCP_WRITE_SCOPE]) };

        await expect(call(readProcedure, undefined, { context: { mcpAccess: noScope } })).rejects.toThrow("permission to read");
        await expect(call(writeProcedure, undefined, { context: { mcpAccess: readOnly } })).rejects.toThrow("permission to modify");
        await expect(call(writeProcedure, undefined, { context: { mcpAccess: readWrite } })).resolves.toEqual({
            id: 1,
            role: RoleType.USER,
        });
    });

    it("isolates concurrent MCP calls via explicit context", async () => {
        const results = await Promise.all([1, 2].map((userId) =>
            call(readProcedure, undefined, {
                context: { mcpAccess: { userId, role: RoleType.USER, username: "owner", scopes: new Set([MCP_READ_SCOPE]) } },
            }),
        ));

        expect(results).toEqual([
            { id: 1, role: RoleType.USER },
            { id: 2, role: RoleType.USER },
        ]);
    });

    it("rejects MCP context on web-only publicAuthProcedure without checking browser sessions", async () => {
        const webOnlyProcedure = publicAuthProcedure.handler(({ context: { currentUser } }) => currentUser ?? null);
        const mcpAccess = { userId: 1, role: RoleType.USER, username: "owner", scopes: new Set([MCP_READ_SCOPE]) };

        await expect(call(webOnlyProcedure, undefined, { context: { reqHeaders: new Headers(), mcpAccess } }))
            .rejects.toThrow("available on the website");
        expect(mocks.getSession).not.toHaveBeenCalled();
    });
});


describe("profile and activated media-list authorization boundaries", () => {
    const targetUser = {
        id: 10,
        name: "list-owner",
        privacy: PrivacyType.PRIVATE,
        userMediaSettings: [
            { mediaType: MediaType.MOVIES, active: true },
            { mediaType: MediaType.ANIME, active: false },
        ],
    };

    const previewProcedure = mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profilePreviewMiddleware)
        .handler(({ context }) => ({ targetId: context.targetUser.id, viewerId: context.currentUser?.id }));

    const profileContentProcedure = mediaPublicProcedure
        .input(usernameParamSchema)
        .use(profileAuthMiddleware)
        .handler(({ context }) => ({ userId: context.user.id, viewerId: context.currentUser?.id }));

    const activePreviewProcedure = mediaPublicProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(profilePreviewMiddleware)
        .use(activeMediaListMiddleware)
        .handler(() => "visible");

    const activeContentProcedure = mediaPublicProcedure
        .input(mediaTypeSchema.extend(usernameParamSchema.shape))
        .use(profileAuthMiddleware)
        .use(activeMediaListMiddleware)
        .handler(() => "visible");

    beforeEach(() => {
        vi.resetAllMocks();
        mocks.updateUserLastSeen.mockResolvedValue(undefined);
        mocks.getSession.mockResolvedValue({ response: null, headers: new Headers() });
        mocks.findByUsername.mockReturnValue(targetUser);
        mocks.decideProfile.mockReturnValue({ allowed: true });
    });

    it("resolves private users for public header previews without authorizing profile content", async () => {
        mocks.getSession.mockResolvedValue({
            headers: new Headers(),
            response: {
                session: { id: "sess-20" },
                user: { id: "20", name: "viewer", role: RoleType.USER, ratingSystem: "score" },
            },
        });

        await expect(call(previewProcedure, { username: targetUser.name }, { context: { reqHeaders: new Headers() } }))
            .resolves.toEqual({ targetId: 10, viewerId: 20 });

        expect(mocks.findByUsername).toHaveBeenCalledWith(targetUser.name);
        expect(mocks.decideProfile).not.toHaveBeenCalled();
    });

    it("blocks restricted profile content with typed PROFILE_ACCESS_DENIED error", async () => {
        mocks.decideProfile.mockReturnValue({ allowed: false, reason: DenialReason.PROFILE_RESTRICTED });

        await expect(call(profileContentProcedure, { username: targetUser.name }, { context: {} }))
            .rejects.toMatchObject({ code: "PROFILE_ACCESS_DENIED", data: { visibility: "restricted" } });
    });

    it("passes authorized profile content under the protected user context", async () => {
        mocks.getSession.mockResolvedValue({
            headers: new Headers(),
            response: {
                session: { id: "sess-20" },
                user: { id: "20", name: "viewer", role: RoleType.USER, ratingSystem: "score" },
            },
        });

        await expect(call(profileContentProcedure, { username: targetUser.name }, { context: { reqHeaders: new Headers() } }))
            .resolves.toEqual({ userId: 10, viewerId: 20 });
    });

    it.each([
        ["public preview", activePreviewProcedure],
        ["authorized content", activeContentProcedure],
    ])("rejects inactive lists before running the %s handler", async (_label, procedure) => {
        await expect(call(procedure, { username: targetUser.name, mediaType: MediaType.ANIME }, { context: {} }))
            .rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it.each([
        ["public preview", activePreviewProcedure],
        ["authorized content", activeContentProcedure],
    ])("passes active lists through the %s boundary", async (_label, procedure) => {
        await expect(call(procedure, { username: targetUser.name, mediaType: MediaType.MOVIES }, { context: {} }))
            .resolves.toBe("visible");
    });
});
