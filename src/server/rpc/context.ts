import type {McpAccess} from "@/server/mcp/tool-context";
import type {RequestHeadersPluginContext, ResponseHeadersPluginContext} from "@orpc/server/plugins";


export interface RpcContext extends RequestHeadersPluginContext, ResponseHeadersPluginContext {
    mcpAccess?: McpAccess;
}


export interface SessionUser {
    id: number;
    name: string;
    role: string;
    ratingSystem: string;
}


export interface MediaActorUser {
    id: number;
    role: string;
}
