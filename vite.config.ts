import path from "path";
import {defineConfig, loadEnv} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {tanstackRouter} from "@tanstack/router-plugin/vite";
import {reactClickToComponent} from "vite-plugin-react-click-to-component";


export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, import.meta.dirname, "");
    const apiTarget = process.env.VITE_API_TARGET ?? "http://127.0.0.1:3001";
    const uploadsDirName = process.env.UPLOADS_DIR_NAME || env.UPLOADS_DIR_NAME || "static";
    const baseUrl = process.env.VITE_BASE_URL || env.VITE_BASE_URL || "http://localhost:3000";

    return {
        server: {
            allowedHosts: [
                new URL(baseUrl).hostname,
            ],
            proxy: {
                "/api": { target: apiTarget, changeOrigin: false },
                "/.well-known": { target: apiTarget, changeOrigin: false },
                [`/${uploadsDirName}`]: { target: apiTarget, changeOrigin: false },
            },
        },
        resolve: {
            tsconfigPaths: true,
            alias: {
                "@": path.resolve(import.meta.dirname, "./src"),
            },
        },
        build: {
            outDir: "dist/client",
            emptyOutDir: true,
            rolldownOptions: {
                output: {
                    codeSplitting: {
                        includeDependenciesRecursively: false,
                        groups: [
                            {
                                name: "react",
                                priority: 40,
                                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                            },
                            {
                                name: "tanstack-router",
                                priority: 30,
                                test: /[\\/]node_modules[\\/]@tanstack[\\/](react-router|router-core|history)[\\/]/,
                            },
                            {
                                name: "tanstack-query",
                                priority: 20,
                                test: /[\\/]node_modules[\\/]@tanstack[\\/](react-query|query-core)[\\/]/,
                            },
                            {
                                name: "achievement-icons",
                                priority: 15,
                                test: /[\\/]node_modules[\\/]react-icons[\\/]gi[\\/]/,
                            },
                            {
                                name: "icons",
                                priority: 10,
                                test: /[\\/]node_modules[\\/](lucide-react|react-icons)[\\/]/,
                            },
                            {
                                name: "charts",
                                priority: 10,
                                test: /[\\/]node_modules[\\/]@tanstack[\\/]charts[\\/]/,
                            },
                            {
                                name: "analytics",
                                priority: 10,
                                test: /[\\/]node_modules[\\/](posthog-js-lite|@posthog[\\/]core)[\\/]/,
                            },
                        ],
                    },
                },
            },
        },
        plugins: [
            tanstackRouter({
                target: "react",
                semicolons: true,
                quoteStyle: "double",
                autoCodeSplitting: true,
                routesDirectory: "./src/client/routes",
                generatedRouteTree: "./src/client/routeTree.gen.ts",
                codeSplittingOptions: {
                    defaultBehavior: [
                        [
                            "component",
                            "errorComponent",
                            "notFoundComponent",
                            "loader",
                        ],
                    ],
                },
            }),
            react({ compiler: true }),
            reactClickToComponent(),
            tailwindcss(),
        ],
    };
});
