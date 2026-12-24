/**
 * Production HTTP server serving static SPA assets, `index.html`,
 * user uploads, Better Auth, MCP, and oRPC endpoints.
 */

import path from "node:path";
import {logger} from "@/server/core/logger";
import {installProcessErrorHandlers} from "@/server/core/process-errors";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";
import {closeServerResources, createApiRoutes, getStaticCacheControl} from "@/server/http";


export async function startServer() {
    installProcessErrorHandlers();

    const isCompiled = import.meta.url.startsWith("file:///$bunfs/");
    const PORT = Number(process.env.PORT ?? 3000);
    const CLIENT_DIR = path.resolve(
        isCompiled ? path.dirname(process.execPath) : path.resolve(import.meta.dirname, "../../dist"),
        "client",
    );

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
            await closeServerResources();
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

        const indexPath = path.join(CLIENT_DIR, "index.html");
        const indexFile = Bun.file(indexPath);
        if (!await indexFile.exists()) {
            throw new Error(`Missing SPA entry at ${indexPath}`);
        }
        const indexHtml = await indexFile.bytes();

        const glob = new Bun.Glob("**/*");
        const routes: Record<string, (req: Request) => Response | Promise<Response>> = {};

        for await (const relativePath of glob.scan({ cwd: CLIENT_DIR })) {
            if (relativePath === "index.html") continue;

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

                return new Response(req.method === "HEAD" ? null : indexHtml, { headers });
            }

            return new Response("Method Not Allowed", { status: 405 });
        };

        routes["/*"] = handlePage;
        Object.assign(routes, createApiRoutes({ isShuttingDown: () => isShuttingDown }));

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


if (import.meta.main) {
    await startServer();
}
