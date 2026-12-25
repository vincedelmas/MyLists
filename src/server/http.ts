import path from "node:path";
import {serverEnv} from "@/server/env";
import {db} from "@/server/database/db";
import {logger} from "@/server/core/logger";
import {auth} from "@/server/core/auth/auth";
import {rpcHandler} from "@/server/rpc/handler";
import {handleMcpRequest} from "@/server/mcp/handler";
import {closeRedisConnection} from "@/server/core/cache/redis-client";
import {installProcessErrorHandlers} from "@/server/core/process-errors";


export const getStaticCacheControl = (pathname: string) => {
    // Vite fingerprints built assets; image-saver gives each saved image a new random filename.
    const isVersioned = /^\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(pathname)
        || /(?:^|\/)[a-f0-9]{32}\.(?:jpg|webp)$/.test(pathname);

    return isVersioned ? "public, max-age=31536000, immutable" : "no-cache";
};


const allowedOrigin = new URL(serverEnv.VITE_BASE_URL).origin;


const checkRpcOrigin = (request: Request) => {
    const origin = request.headers.get("origin");
    const secFetchSite = request.headers.get("sec-fetch-site");
    const invalidOrigin = Boolean(origin && origin !== allowedOrigin);
    const invalidFetchSite = Boolean(secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none");

    if (invalidOrigin || invalidFetchSite) {
        logger.warn(
            {
                method: request.method,
                pathname: new URL(request.url).pathname,
                host: request.headers.get("Host"),
                origin,
                referer: request.headers.get("Referer"),
                secFetchSite,
                forwardedHost: request.headers.get("X-Forwarded-Host"),
                forwardedProto: request.headers.get("X-Forwarded-Proto"),
            },
            "CSRF validation failed",
        );
        return false;
    }

    return true;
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


export const createApiRoutes = () => {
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


export const handleServerError = (err: Error) => {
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


export const registerShutdown = (server: Bun.Server<undefined>) => {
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
        idleTimeout: 120,
        routes: {
            ...createApiRoutes(),
            "/*": () => new Response("Not Found", { status: 404 }),
        },
        error: handleServerError,
    });

    logger.info({ port: server.port, hostname: server.hostname }, "API server running");
    return server;
};


if (import.meta.main) {
    registerShutdown(createApiServer());
}
