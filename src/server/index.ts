/**
 * HTTP server serving Better Auth, MCP, oRPC, user uploads,
 * and (in production) static SPA assets and `index.html`.
 */

import path from "node:path";
import {serverEnv} from "@/server/env";
import {db} from "@/server/database/db";
import {logger} from "@/server/core/logger";
import {auth} from "@/server/core/auth/auth";
import {rpcHandler} from "@/server/rpc/handler";
import {handleMcpRequest} from "@/server/mcp/handler";
import {closeRedisConnection} from "@/server/core/cache/redis-client";
import {installProcessErrorHandlers} from "@/server/core/process-errors";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";


const IDLE_TIMEOUT_SECONDS = 120;
const allowedOrigin = new URL(serverEnv.VITE_BASE_URL).origin;


const getStaticCacheControl = (pathname: string) => {
    // Vite fingerprints built assets; image-saver gives each saved image a new random filename.
    const isVersioned = /^\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(pathname)
        || /(?:^|\/)[a-f0-9]{32}\.(?:jpg|webp)$/.test(pathname);

    return isVersioned ? "public, max-age=31536000, immutable" : "no-cache";
};


const checkRpcOrigin = (request: Request) => {
    const origin = request.headers.get("origin");
    const secFetchSite = request.headers.get("sec-fetch-site");
    return (!origin || origin === allowedOrigin)
        && (!secFetchSite || secFetchSite === "same-origin" || secFetchSite === "none");
};


const createUploadsHandler = () => {
    const uploadsDirName = serverEnv.UPLOADS_DIR_NAME;
    const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;
    const uploadsRoot = path.resolve(baseUploadsLocation);
    const routePrefix = `/${uploadsDirName}/`;

    return async (req: Request) => {
        let relativePath: string;
        const url = new URL(req.url);

        try {
            relativePath = decodeURIComponent(url.pathname.slice(routePrefix.length));
        }
        catch {
            return new Response("Bad Request", { status: 400 });
        }

        const resolvedPath = path.resolve(baseUploadsLocation, relativePath);

        if (!resolvedPath.startsWith(`${uploadsRoot}${path.sep}`) && resolvedPath !== uploadsRoot) {
            return new Response("Not Found", { status: 404 });
        }

        const file = Bun.file(resolvedPath);
        if (!await file.exists()) return new Response("Not Found", { status: 404 });

        return new Response(file, {
            headers: {
                "Cache-Control": getStaticCacheControl(relativePath),
                "Content-Type": file.type || "application/octet-stream",
            },
        });
    };
};


const createApiRoutes = () => {
    const uploadsRoute = `/${serverEnv.UPLOADS_DIR_NAME}/*`;

    return {
        "/api/rpc/*": async (req: Request) => {
            if (!checkRpcOrigin(req)) {
                return new Response("Forbidden", { status: 403 });
            }

            const { matched, response } = await rpcHandler.handle(req, {
                prefix: "/api/rpc",
                context: { mcpAccess: undefined },
            });

            return matched && response ? response : new Response("Not Found", { status: 404 });
        },
        "/api/auth/*": (req: Request) => auth.handler(req),
        "/api/mcp": (req: Request) => {
            if (req.method !== "GET" && req.method !== "POST" && req.method !== "DELETE") {
                return new Response("Method Not Allowed", { status: 405 });
            }
            return handleMcpRequest(req);
        },
        "/.well-known/*": (req: Request) => {
            if (req.method !== "GET" && req.method !== "HEAD") {
                return new Response("Method Not Allowed", { status: 405 });
            }
            return auth.handler(req);
        },
        [uploadsRoute]: createUploadsHandler(),
    } as Record<string, (req: Request) => Response | Promise<Response>>;
};


const handleServerError = (err: Error) => {
    logger.error({ err }, "Unhandled HTTP server error");
    return new Response("Internal Server Error", { status: 500 });
};


export const closeServerResources = async () => {
    try {
        await closeRedisConnection();
    }
    finally {
        db.$client.close();
    }
};


const registerShutdown = (server: Bun.Server<undefined>) => {
    let shuttingDown = false;

    const shutdown = async (signal: string) => {
        if (shuttingDown) return;
        shuttingDown = true;
        logger.info({ signal }, "Shutting down server");

        const timeout = setTimeout(() => {
            logger.error("Graceful shutdown timed out after 30s, forcing exit");
            process.exit(1);
        }, 30_000);

        await server.stop();
        await closeServerResources();
        clearTimeout(timeout);
        process.exit(0);
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
};


export const createApiServer = (options?: { port?: number; hostname?: string }) => {
    installProcessErrorHandlers();

    const server = Bun.serve<undefined, string>({
        hostname: options?.hostname ?? "127.0.0.1",
        port: options?.port ?? Number(process.env.API_PORT ?? 3001),
        idleTimeout: IDLE_TIMEOUT_SECONDS,
        routes: {
            ...createApiRoutes(),
            "/*": () => new Response("Not Found", { status: 404 }),
        },
        error: handleServerError,
    });

    logger.info({ port: server.port, hostname: server.hostname }, "API server running");
    return server;
};


export async function startServer() {
    installProcessErrorHandlers();

    const port = Number(process.env.PORT ?? 3000);
    const isCompiled = import.meta.url.startsWith("file:///$bunfs/");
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
    const uploadsPrefix = `${serverEnv.UPLOADS_DIR_NAME}/`;
    const routes: Record<string, (req: Request) => Response | Promise<Response>> = {};

    for await (const relativePath of glob.scan({ cwd: clientDir })) {
        const normalizedPath = relativePath.split(path.sep).join(path.posix.sep);
        if (normalizedPath === "index.html" || normalizedPath.startsWith(uploadsPrefix)) continue;

        const filepath = path.join(clientDir, relativePath);
        const route = `/${normalizedPath}`;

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
        idleTimeout: IDLE_TIMEOUT_SECONDS,
        error: handleServerError,
    });

    registerShutdown(server);
    logger.info({ port: server.port, staticRoutes }, "Server running");
}


if (import.meta.main) {
    if (process.argv.includes("--api-only")) {
        registerShutdown(createApiServer());
    }
    else {
        startServer().catch((err) => {
            logger.fatal({ err }, "Failed to start server");
            process.exit(1);
        });
    }
}
