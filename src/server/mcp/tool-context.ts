import * as z from "zod";
import {and, eq} from "drizzle-orm";
import {createRouterClient} from "@orpc/server";
import {logger} from "@/server/core/logger";
import type {MediaType, RoleType} from "@/shared/utils/enums";
import {userMediaSettings} from "@/server/database/schema";
import {getDbClient} from "@/server/database/async-storage";
import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {FormattedError, NotFoundError, UnauthorizedError} from "@/server/core/errors";
import {
    AuthRequiredError,
    BadRequestError,
    InactiveMediaTypeRpcError,
    InputValidationError,
    ProfileAccessDeniedError,
    RpcNotFoundError,
} from "@/shared/schemas/rpc-errors.schema";
import {MCP_READ_SCOPE, MCP_WRITE_SCOPE} from "@/server/mcp/config";
import {appRouter} from "@/server/rpc/router";
import type {ToolAnnotations, CallToolResult} from "@modelcontextprotocol/sdk/types.js";


export type McpAccess = {
    role: RoleType;
    userId: number;
    username: string;
    scopes: Set<string>;
};


const emptyObjectSchema = z.strictObject({});


type RegisterOptions<T extends z.ZodObject = typeof emptyObjectSchema> = {
    inputSchema?: T;
    write?: boolean;
    description: string;
    annotations?: ToolAnnotations;
};


const toolErrorMessage = (error: unknown) => {
    if (error instanceof z.ZodError) {
        return error.issues.map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    }

    if (error instanceof RpcNotFoundError || error instanceof NotFoundError) {
        return "Media not found.";
    }

    if (error instanceof ProfileAccessDeniedError || error instanceof UnauthorizedError) {
        return "You do not have access to this media.";
    }

    if (
        error instanceof BadRequestError
        || error instanceof AuthRequiredError
        || error instanceof InactiveMediaTypeRpcError
        || error instanceof InputValidationError
        || error instanceof FormattedError
    ) {
        return error.message;
    }
};


export const createToolContext = (server: McpServer, access: McpAccess) => {
    const rpc = createRouterClient(appRouter, {
        context: { mcpAccess: access },
    });

    return {
        rpc,
        role: access.role,
        userId: access.userId,
        scopes: access.scopes,
        username: access.username,
        register<T extends z.ZodObject = typeof emptyObjectSchema>(name: string, options: RegisterOptions<T>, action: (input: z.output<T>) => unknown) {
            const { write = false, annotations, inputSchema, description } = options;
            if (!access.scopes.has(write ? MCP_WRITE_SCOPE : MCP_READ_SCOPE)) {
                return;
            }

            const callTool = async (input: Record<string, unknown>): Promise<CallToolResult> => {
                try {
                    const { mediaType } = input as { mediaType?: MediaType };

                    if (mediaType) {
                        const settings = getDbClient()
                            .select({ active: userMediaSettings.active })
                            .from(userMediaSettings)
                            .where(and(
                                eq(userMediaSettings.mediaType, mediaType),
                                eq(userMediaSettings.userId, access.userId),
                            )).get();

                        if (!settings?.active) {
                            throw new FormattedError("Enable this media list in MyLists settings first.");
                        }
                    }

                    const data = {
                        result: (await action(input as z.output<T>)) ?? null,
                    };

                    return {
                        structuredContent: data,
                        content: [{ type: "text", text: JSON.stringify(data) }],
                    };
                }
                catch (error) {
                    const message = toolErrorMessage(error);
                    if (!message) {
                        logger.error({ err: error, userId: access.userId, tool: name }, "MCP tool failed");
                    }

                    return {
                        isError: true,
                        content: [{ type: "text", text: message ?? "MyLists could not complete this operation. Please try again later." }],
                    };
                }
            };

            server.registerTool<z.ZodObject, z.ZodObject>(name, {
                description,
                inputSchema: (inputSchema ?? emptyObjectSchema).strict(),
                annotations: {
                    readOnlyHint: !write,
                    idempotentHint: true,
                    openWorldHint: false,
                    destructiveHint: false,
                    ...annotations,
                },
            }, callTool);
        },
    };
};


export type ToolContext = ReturnType<typeof createToolContext>;
