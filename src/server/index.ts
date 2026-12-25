/**
 * Production HTTP server serving static SPA assets, `index.html`,
 * user uploads, Better Auth, MCP, and oRPC endpoints.
 */

import path from "node:path";
import {logger} from "@/server/core/logger";
import {installProcessErrorHandlers} from "@/server/core/process-errors";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";
import {createApiRoutes, getStaticCacheControl, handleServerError, registerShutdown} from "@/server/http";


export async function startServer() {
    installProcessErrorHandlers();

    const isCompiled = import.meta.url.startsWith("file:///$bunfs/");
    const port = Number(process.env.PORT ?? 3000);
    const clientDir = path.resolve(
        isCompiled ? path.dirname(process.execPath) : path.resolve(import.meta.dirname, "../../dist"),
        "client",
    );

    const indexPath = path.join(clientDir, "index.html");
    const indexFile = Bun.file(indexPath);
    if (!await indexFile.exists()) {
        throw new Error(`Missing SPA entry at ${indexPath}`);
    }
    const indexHtml = await indexFile.bytes();

    const glob = new Bun.Glob("**/*");
    const routes: Record<string, (req: Request) => Response | Promise<Response>> = {};

    for await (const relativePath of glob.scan({ cwd: clientDir })) {
        if (relativePath === "index.html") continue;

        const filepath = path.join(clientDir, relativePath);
        const route = `/${relativePath.split(path.sep).join(path.posix.sep)}`;

        routes[route] = () => {
            const file = Bun.file(filepath);
            return new Response(file, {
                headers: {
                    "Cache-Control": getStaticCacheControl(route),
                    "Content-Type": file.type || "application/octet-stream",
                },
            });
        };
    }

    const staticRoutes = Object.keys(routes).length;

    routes["/*"] = (req: Request) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
            return new Response("Method Not Allowed", { status: 405 });
        }

        const pathname = new URL(req.url).pathname;
        if (pathname.startsWith("/assets/") || pathname.startsWith("/api/")) {
            return new Response("Not Found", { status: 404 });
        }

        const headers: Record<string, string> = {
            "Cache-Control": "no-cache",
            "Content-Type": "text/html; charset=utf-8",
            ...(pathname.startsWith("/share/") ? SHARED_LINK_RESPONSE_HEADERS : {}),
        };

        return new Response(req.method === "HEAD" ? null : indexHtml, { headers });
    };

    Object.assign(routes, createApiRoutes());

    const server = Bun.serve<undefined, string>({
        port,
        routes,
        idleTimeout: 120,
        error: handleServerError,
    });

    registerShutdown(server);
    logger.info({ port: server.port, staticRoutes }, "Server running");
}


if (import.meta.main) {
    startServer().catch((err) => {
        logger.fatal({ err }, "Failed to start server");
        process.exit(1);
    });
}
