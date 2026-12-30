/**
 * HTTP server serving Better Auth, MCP, oRPC, user uploads,
 * and (in production) static SPA assets and `index.html`.
 */

import path from "node:path";
import {serverEnv} from "@/server/env";
import {logger} from "@/server/core/logger";
import {auth} from "@/server/core/auth/auth";
import {closeDb} from "@/server/database/db";
import {rpcHandler} from "@/server/rpc/handler";
import {handleMcpRequest} from "@/server/mcp/handler";
import {closeRedisConnection} from "@/server/core/cache/redis-client";
import {installProcessErrorHandlers} from "@/server/core/process-errors";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";


const IDLE_TIMEOUT_SECONDS = 120;
const MAX_REQUEST_BODY_BYTES = 25 * 1024 * 1024;
const allowedOrigin = new URL(serverEnv.VITE_BASE_URL).origin;


const getStaticCacheControl = (pathname: string) => {
    // Vite fingerprints built assets; image-saver gives each saved image a new random filename.
    const isVersioned = /^\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(pathname) || /(?:^|\/)[a-f0-9]{32}\.(?:jpg|webp)$/.test(pathname);
    return isVersioned ? "public, max-age=31536000, immutable" : "no-cache";
};


const checkRpcOrigin = (request: Request) => {
    const secFetchSite = request.headers.get("sec-fetch-site");
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
        return false;
    }

    const origin = request.headers.get("origin");
    if (origin) return origin === allowedOrigin;
    if (secFetchSite === "same-origin") return true;

    const referer = request.headers.get("referer");
    if (referer) {
        try {
            return new URL(referer).origin === allowedOrigin;
        }
        catch {
            return false;
        }
    }

    return false;
};


const createUploadsHandler = () => {
    const uploadsDirName = serverEnv.UPLOADS_DIR_NAME;
    const baseUploadsLocation = serverEnv.BASE_UPLOADS_LOCATION;

    const routePrefix = `/${uploadsDirName}/`;
    const uploadsRoot = path.resolve(baseUploadsLocation);

    return async (req: Request) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
            return new Response("Method Not Allowed", { status: 405 });
        }

        let relativePath: string;
        const url = new URL(req.url);

        try {
            relativePath = decodeURIComponent(url.pathname.slice(routePrefix.length));
        }
        catch {
            return new Response("Bad Request", { status: 400 });
        }

        if (!relativePath || relativePath.includes("\0")) {
            return new Response("Bad Request", { status: 400 });
        }

        const resolvedPath = path.resolve(baseUploadsLocation, relativePath);

        if (!resolvedPath.startsWith(`${uploadsRoot}${path.sep}`)) {
            return new Response("Not Found", { status: 404 });
        }

        const file = Bun.file(resolvedPath);
        if (!await file.exists()) return new Response("Not Found", { status: 404 });

        return new Response(req.method === "HEAD" ? null : file, {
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
        closeDb();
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
        error: handleServerError,
        idleTimeout: IDLE_TIMEOUT_SECONDS,
        maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
        hostname: options?.hostname ?? "127.0.0.1",
        port: options?.port ?? Number(process.env.API_PORT ?? 3001),
        routes: {
            ...createApiRoutes(),
            "/*": () => new Response("Not Found", { status: 404 }),
        },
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

    const glob = new Bun.Glob("**/*");
    const indexHtml = await indexFile.bytes();

    const uploadsPrefix = `${serverEnv.UPLOADS_DIR_NAME}/`;
    const routes: Record<string, (req: Request) => Response | Promise<Response>> = {};

    for await (const relativePath of glob.scan({ cwd: clientDir })) {
        const normalizedPath = relativePath.split(path.sep).join(path.posix.sep);
        if (normalizedPath === "index.html" || normalizedPath.startsWith(uploadsPrefix)) continue;

        const filepath = path.join(clientDir, relativePath);
        const route = `/${normalizedPath}`;

        routes[route] = (req: Request) => {
            if (req.method !== "GET" && req.method !== "HEAD") {
                return new Response("Method Not Allowed", { status: 405 });
            }

            const file = Bun.file(filepath);
            return new Response(req.method === "HEAD" ? null : file, {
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
        if (pathname.startsWith("/assets/") || pathname.startsWith("/api/") || /\.(?:txt|xml|ico|json)$/.test(pathname)) {
            return new Response("Not Found", { status: 404 });
        }

        const headers: Record<string, string> = {
            "Cache-Control": "no-cache",
            "Content-Type": "text/html; charset=utf-8",
            ...(pathname.startsWith("/reset-password") ? { "Referrer-Policy": "no-referrer" } : {}),
            ...(pathname.startsWith("/share/") ? SHARED_LINK_RESPONSE_HEADERS : {}),
        };

        return new Response(req.method === "HEAD" ? null : indexHtml, { headers });
    };

    Object.assign(routes, createApiRoutes());

    const server = Bun.serve<undefined, string>({
        port,
        routes,
        error: handleServerError,
        idleTimeout: IDLE_TIMEOUT_SECONDS,
        maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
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
