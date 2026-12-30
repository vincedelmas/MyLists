import type {McpAccess} from "@/server/mcp/tool-context";
import type {RequestHeadersHandlerPluginContext, ResponseHeadersHandlerPluginContext} from "@orpc/server/plugins";


export interface RpcContext extends RequestHeadersHandlerPluginContext, ResponseHeadersHandlerPluginContext {
    mcpAccess?: McpAccess;
}


export interface SessionUser {
    id: number;
    name: string;
    role: string;
    sessionId: string;
    ratingSystem: string;
}


export interface MediaActorUser {
    id: number;
    role: string;
}
