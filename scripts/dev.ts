const apiPort = process.env.API_PORT ?? "3001";
const webPort = process.env.PORT ?? "3000";
const apiTarget = `http://127.0.0.1:${apiPort}`;

const api = Bun.spawn([process.execPath, "--watch", "src/server/index.ts", "--api-only"], {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
    env: {
        ...process.env,
        API_PORT: apiPort,
    },
});

const web = Bun.spawn([process.execPath, "--bun", "vite", "dev", "--port", webPort], {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
    env: {
        ...process.env,
        VITE_API_TARGET: apiTarget,
    },
});

let shuttingDown = false;
const shutdown = (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    api.kill("SIGTERM");
    web.kill("SIGTERM");
    process.exit(code);
};

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

const firstExit = await Promise.race([
    api.exited.then((code) => ({ name: "api", code })),
    web.exited.then((code) => ({ name: "web", code })),
]);

if (!shuttingDown) {
    shutdown(firstExit.code ?? 1);
}

export {};
