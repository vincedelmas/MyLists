import path from "node:path";
import {loadEnv} from "vite";
import {cp, mkdir, rm} from "node:fs/promises";


const BINARY_ENTRY_SOURCE = `
if (process.argv[2] === "--internal-sql-worker") {
    await import("../src/lib/server/domain/mcp/sql-query/query-process.js");
}
else if (process.argv[2] === "cli") {
    process.argv.splice(2, 1);
    await import("../src/cli/index");
}
else {
    const [{ startServer }, { default: handler }] = await Promise.all([
        import("../server"),
        import("./server/server.js"),
    ]);
    await startServer(handler);
}
`.trimStart();


const run = async (cmd: string[], env: Record<string, string | undefined> = process.env) => {
    const proc = Bun.spawn(cmd, {
        env,
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
    });
    const exitCode = await proc.exited;
    if (exitCode !== 0) {
        process.exit(exitCode);
    }
};


// 1. Build client SPA and server bundle.
await run(["bun", "--bun", "vite", "build"], {
    ...process.env,
    LOG_LEVEL: "silent",
    DATABASE_URL: ":memory:",
    SKIP_ENV_VALIDATION: "1",
    BETTER_AUTH_SECRET: "build-time-prerender-placeholder-secret",
});


// 2. Copy @fontsource* font packages from package.json next to compiled binary for takumi-js.
const pkg = await Bun.file(path.resolve("package.json")).json() as { dependencies?: Record<string, string> };
const fontPackages = Object.keys(pkg.dependencies ?? {}).filter((name) => /^@fontsource(-variable)?\//.test(name));

const fontsOutDir = path.resolve("dist/fonts");
await rm(fontsOutDir, { recursive: true, force: true });
await mkdir(fontsOutDir, { recursive: true });

await Promise.all(fontPackages.map((fontPkg) => cp(
    path.resolve("node_modules", fontPkg, "files"),
    path.join(fontsOutDir, fontPkg, "files"),
    { recursive: true },
)));


// 3. Compile unified server + CLI + SQL worker into a standalone native AOT executable.
const viteEnv = {
    DEV: false,
    PROD: true,
    MODE: "production",
    ...loadEnv("production", process.cwd(), "VITE_"),
};

const tempEntryPath = path.resolve("dist/.entry.ts");
await Bun.write(tempEntryPath, BINARY_ENTRY_SOURCE);

try {
    await run([
        "bun",
        "compile",
        "--define",
        `import.meta.env:${JSON.stringify(viteEnv)}`,
        tempEntryPath,
        "--outfile=./dist/mylists",
    ]);
}
finally {
    await rm(tempEntryPath, { force: true });
}
