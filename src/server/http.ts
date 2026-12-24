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
    const isVersioned = /^\/assets\/[^/]+-[\w-]{8}\.[^/]+$/.test(pathname)
        || /(?:^|\/)[a-f0-9]{32}\.(?:jpg|webp)$/.test(pathname);

    return isVersioned ? "public, max-age=31536000, immutable" : "no-cache";
};


const logCsrfFailure = (request: Request) => {
    const requestUrl = new URL(request.url);

    logger.warn(
        {
            method: request.method,
            pathname: requestUrl.pathname,
            requestOrigin: requestUrl.origin,
            host: request.headers.get("Host"),
            origin: request.headers.get("Origin"),
            referer: request.headers.get("Referer"),
            userAgent: request.headers.get("User-Agent"),
            secFetchSite: request.headers.get("Sec-Fetch-Site"),
            forwardedHost: request.headers.get("X-Forwarded-Host"),
            forwardedProto: request.headers.get("X-Forwarded-Proto"),
        },
        "CSRF validation failed",
    );
};


const allowedOrigin = new URL(serverEnv.VITE_BASE_URL).origin;


const checkRpcOrigin = (request: Request) => {
    const origin = request.headers.get("origin");
    if (origin && origin !== allowedOrigin) {
        logCsrfFailure(request);
        return false;
    }

    const secFetchSite = request.headers.get("sec-fetch-site");
    if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
        logCsrfFailure(request);
        return false;
    }

    return true;
};


export const createUploadsHandler = () => {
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


export const createApiRoutes = (options?: { isShuttingDown?: () => boolean }) => {
    const isShuttingDown = options?.isShuttingDown ?? (() => false);
    const uploadsRoute = `/${serverEnv.UPLOADS_DIR_NAME}/*`;
    const uploadsHandler = createUploadsHandler();

    const guardShutdown = (handler: (req: Request) => Response | Promise<Response>) => (req: Request) => {
        if (isShuttingDown()) {
            return new Response("Service Unavailable", { status: 503, headers: { "Retry-After": "5" } });
        }
        return handler(req);
    };

    const handleRpc = guardShutdown(async (req: Request) => {
        if (!checkRpcOrigin(req)) {
            return new Response("Forbidden", { status: 403 });
        }

        const { matched, response } = await rpcHandler.handle(req, {
            prefix: "/api/rpc",
            context: { mcpAccess: undefined },
        });

        if (matched && response) {
            return response;
        }

        return new Response("Not Found", { status: 404 });
    });

    const handleAuth = guardShutdown((req: Request) => auth.handler(req));

    const handleMcp = guardShutdown((req: Request) => {
        if (req.method !== "GET" && req.method !== "POST" && req.method !== "DELETE") {
            return new Response("Method Not Allowed", { status: 405 });
        }
        return handleMcpRequest(req);
    });

    const handleWellKnown = guardShutdown((req: Request) => {
        if (req.method !== "GET" && req.method !== "HEAD") {
            return new Response("Method Not Allowed", { status: 405 });
        }
        return auth.handler(req);
    });

    return {
        "/api/rpc/*": handleRpc,
        "/api/auth/*": handleAuth,
        "/api/mcp": handleMcp,
        "/.well-known/*": handleWellKnown,
        [uploadsRoute]: uploadsHandler,
    } as Record<string, (req: Request) => Response | Promise<Response>>;
};


export const closeServerResources = async () => {
    try {
        await closeRedisConnection();
    }
    finally {
        db.$client.close();
    }
};


export const createApiServer = (options?: { port?: number; hostname?: string }) => {
    installProcessErrorHandlers();

    const server = Bun.serve<undefined, string>({
        hostname: options?.hostname ?? "127.0.0.1",
        port: options?.port ?? Number(process.env.API_PORT ?? 3001),
        routes: {
            ...createApiRoutes(),
            "/*": () => new Response("Not Found", { status: 404 }),
        },
        error(err) {
            logger.error({ err }, "Bun API server error");
            return new Response("Internal Server Error", { status: 500 });
        },
    });

    logger.info({ port: server.port, hostname: server.hostname }, "API server running");
    return server;
};


if (import.meta.main) {
    const server = createApiServer();
    const shutdown = async () => {
        await server.stop();
        await closeServerResources();
        process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}
