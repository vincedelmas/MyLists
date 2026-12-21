/**
 * Production HTTP server serving static SPA assets, pre-rendered `_shell.html`,
 * user uploads, and TanStack Start API / server-function routes.
 */

import path from "node:path";
import type {Logger} from "pino";
import {serverEnv} from "@/env/server";
import {getStaticCacheControl} from "@/lib/server/core/static-cache-control";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/lib/schemas/shared-links.schema";


export interface StartHandler {
    logger: Logger;
    closeResources?: () => Promise<void>;
    installProcessErrorHandlers: () => void;
    fetch: (req: Request) => Response | Promise<Response>;
}


export async function startServer(handler: StartHandler) {
    const { logger } = handler;
    handler.installProcessErrorHandlers();

    const isCompiled = import.meta.url.startsWith("file:///$bunfs/");

    const PORT = Number(process.env.PORT ?? 3000);
    const UPLOADS_DIR_NAME = serverEnv.UPLOADS_DIR_NAME;
    const BASE_UPLOADS_LOCATION = serverEnv.BASE_UPLOADS_LOCATION;

    const UPLOADS_ROUTE = `/${UPLOADS_DIR_NAME}/*`;
    const CLIENT_DIR = path.resolve(isCompiled ? path.dirname(process.execPath) : path.resolve(import.meta.dir, "dist"), "client");

    let isShuttingDown = false;
    let server: Bun.Server<undefined> | undefined;

    const shutdown = async (signal: string) => {
        if (isShuttingDown) return;

        isShuttingDown = true;
        logger.info({ signal }, "Starting graceful shutdown");

        const shutdownTimeout = setTimeout(() => {
            logger.error("Graceful shutdown timed out after 30 seconds, forcing exit");
            process.exit(1);
        }, 30_000);

        try {
            await server?.stop();
            await handler.closeResources?.();
        }
        catch (err) {
            logger.error({ err }, "Failed to shutdown gracefully");
            process.exit(1);
        }

        clearTimeout(shutdownTimeout);
        logger.info("Server stopped gracefully");
        process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    try {
        logger.info({ port: PORT }, "Starting server");

        const shellPath = path.join(CLIENT_DIR, "_shell.html");
        const shellFile = Bun.file(shellPath);
        if (!await shellFile.exists()) {
            throw new Error(`Missing SPA shell at ${shellPath}`);
        }
        const shellHtml = await shellFile.bytes();

        const glob = new Bun.Glob("**/*");
        const routes: Record<string, (req: Request) => Response | Promise<Response>> = {};

        for await (const relativePath of glob.scan({ cwd: CLIENT_DIR })) {
            if (relativePath === "_shell.html") continue;

            const filepath = path.join(CLIENT_DIR, relativePath);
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

        logger.info({ count: Object.keys(routes).length }, "Registered static routes");

        routes[UPLOADS_ROUTE] = async (req: Request) => {
            let relativePath: string;
            const url = new URL(req.url);
            const routePrefix = `/${UPLOADS_DIR_NAME}/`;

            try {
                relativePath = decodeURIComponent(url.pathname.slice(routePrefix.length));
            }
            catch {
                return new Response("Bad Request", { status: 400 });
            }

            const uploadsRoot = path.resolve(BASE_UPLOADS_LOCATION);
            const resolvedPath = path.resolve(BASE_UPLOADS_LOCATION, relativePath);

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

        const handleBackend = (req: Request) => {
            if (isShuttingDown) {
                return new Response("Service Unavailable", { status: 503, headers: { "Retry-After": "5" } });
            }
            return handler.fetch(req);
        };

        const handlePage = (req: Request) => {
            if (isShuttingDown) {
                return new Response("Service Unavailable", { status: 503, headers: { "Retry-After": "5" } });
            }

            if (req.method === "GET" || req.method === "HEAD") {
                const pathname = new URL(req.url).pathname;

                const headers: Record<string, string> = {
                    "Cache-Control": "no-cache",
                    "Content-Type": "text/html; charset=utf-8",
                    ...(pathname.startsWith("/share/") ? SHARED_LINK_RESPONSE_HEADERS : {}),
                };

                return new Response(req.method === "HEAD" ? null : shellHtml, { headers });
            }

            return handler.fetch(req);
        };

        routes["/*"] = handlePage;
        routes["/api/*"] = handleBackend;
        routes["/_serverFn/*"] = handleBackend;
        routes["/.well-known/*"] = handleBackend;

        server = Bun.serve<undefined, string>({
            port: PORT,
            routes,
            error(err) {
                logger.error({ err }, "Bun server error");
                return new Response("Internal Server Error", { status: 500 });
            },
        });

        logger.info({ port: server.port, url: `http://localhost:${server.port}` }, "Server running");
    }
    catch (err) {
        logger.fatal({ err }, "Failed to start server");
        process.exit(1);
    }
}
