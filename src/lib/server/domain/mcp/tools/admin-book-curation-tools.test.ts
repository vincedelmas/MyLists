import {describe, expect, it, vi} from "vitest";
import {RoleType} from "@/lib/utils/enums";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/lib/server/core/mcp/config";
import {createToolContext} from "@/lib/server/core/mcp/tool-context";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {registerAdminBookCurationTools} from "./admin-book-curation-tools";


vi.mock("@/env/client", () => ({ clientEnv: { VITE_BASE_URL: "http://localhost:3000" } }));
vi.mock("@/env/server", () => ({ serverEnv: { UPLOADS_DIR_NAME: "static" } }));
vi.mock("@/lib/server/core/logger", () => ({ logger: { error: vi.fn() } }));
vi.mock("@/lib/server/database/async-storage", () => ({ getDbClient: vi.fn() }));


const registerFor = (role: RoleType, scopes = [MCP_READ_SCOPE, MCP_WRITE_SCOPE]) => {
    const registerTool = vi.fn();
    const registerPrompt = vi.fn();
    const server = { registerTool, registerPrompt } as unknown as McpServer;
    const context = createToolContext(server, {
        role,
        userId: 1,
        username: "tester",
        scopes: new Set(scopes),
    });

    registerAdminBookCurationTools(context, server);

    return {
        toolNames: registerTool.mock.calls.map(call => call[0]),
        promptNames: registerPrompt.mock.calls.map(call => call[0]),
    };
};


describe("MCP admin book curation tools", () => {
    it.each([RoleType.USER, RoleType.MANAGER])("exposes no admin tools or prompts for %s", (role) => {
        const result = registerFor(role);

        expect(result.toolNames).toEqual([]);
        expect(result.promptNames).toEqual([]);
    });

    it("exposes all admin book-curation tools and prompt for admins with write scope", () => {
        const result = registerFor(RoleType.ADMIN);

        expect(result.toolNames).toEqual([
            "admin_query_books",
            "admin_update_books",
            "admin_propose_book_curation",
        ]);
        expect(result.promptNames).toEqual(["curate_books"]);
    });

    it("exposes only read-only admin tools and omits the write prompt when admin has read-only consent", () => {
        const result = registerFor(RoleType.ADMIN, [MCP_READ_SCOPE]);

        expect(result.toolNames).toEqual(["admin_query_books"]);
        expect(result.promptNames).toEqual([]);
    });
});
