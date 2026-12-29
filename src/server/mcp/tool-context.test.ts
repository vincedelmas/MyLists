import * as z from "zod";
import {describe, expect, it, vi} from "bun:test";
import {createToolContext} from "./tool-context";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "./config";
import {RoleType} from "@/shared/utils/enums";
import {rpcErrors} from "@/shared/schemas/rpc-errors.schema";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import type {CallToolResult} from "@modelcontextprotocol/sdk/types.js";


type RegisteredHandler = (input: Record<string, unknown>) => Promise<CallToolResult>;


const createRegistry = (scopes = [MCP_READ_SCOPE, MCP_WRITE_SCOPE]) => {
    const handlers = new Map<string, RegisteredHandler>();
    const registerTool = vi.fn((name: string, _config: unknown, action: RegisteredHandler) => {
        handlers.set(name, action);
    });
    const context = createToolContext({ registerTool } as unknown as McpServer, {
        userId: 1,
        role: RoleType.USER,
        username: "owner",
        scopes: new Set(scopes),
    });

    return { context, registerTool, handlers };
};


const toolOptions = { inputSchema: z.object({}), description: "Update the connected user's media." };


describe("MCP tool results", () => {
    it("returns a JSON-serializable success result for functions with no return value", async () => {
        const { context, handlers } = createRegistry();
        context.register("edit_media_tag", { ...toolOptions, write: true }, async () => {});

        const result = await handlers.get("edit_media_tag")!({});

        expect(result).toEqual({
            structuredContent: { result: null },
            content: [{ type: "text", text: '{"result":null}' }],
        });
        expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
    });

    it("returns actionable errors instead of reporting a successful update", async () => {
        const { context, handlers } = createRegistry();
        context.register("update_media", { ...toolOptions, write: true }, () => {
            throw rpcErrors.BAD_REQUEST({ message: "This movie is not in your list." });
        });

        expect(await handlers.get("update_media")!({})).toEqual({
            isError: true,
            content: [{ type: "text", text: "This movie is not in your list." }],
        });
    });

    it("exposes only read tools when the connection has read-only consent", () => {
        const { context, registerTool } = createRegistry([MCP_READ_SCOPE]);
        context.register("media_details", toolOptions, () => ({ mediaId: 1 }));
        context.register("update_media", { ...toolOptions, write: true }, () => {});

        expect(registerTool).toHaveBeenCalledTimes(1);
        expect(registerTool.mock.calls[0][0]).toBe("media_details");
    });
});
