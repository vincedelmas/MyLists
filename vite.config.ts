import path from "path";
import {defineConfig, loadEnv} from "vite";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import {tanstackStart} from "@tanstack/react-start/plugin/vite";
import react, {reactCompilerPreset} from "@vitejs/plugin-react";
import {reactClickToComponent} from "vite-plugin-react-click-to-component";


export default defineConfig(({ mode }) => ({
    server: {
        allowedHosts: [
            new URL(loadEnv(mode, import.meta.dirname, "VITE_BASE_URL").VITE_BASE_URL ?? "http://localhost:3000").hostname,
        ],
    },
    ssr: {
        external: ["takumi-js", "@takumi-rs/core"],
    },
    optimizeDeps: {
        exclude: ["takumi-js", "@takumi-rs/core"],
    },
    resolve: {
        tsconfigPaths: true,
        alias: {
            "@": path.resolve(import.meta.dirname, "./src"),
        },
    },
    environments: {
        client: {
            build: {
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
        },
    },
    plugins: [
        tanstackStart({
            router: {
                semicolons: true,
                quoteStyle: "double",
                codeSplittingOptions: {
                    defaultBehavior: [
                        [
                            "component",
                            "pendingComponent",
                            "errorComponent",
                            "notFoundComponent",
                            "loader",
                        ],
                    ],
                },
            },
        }),
        react(),
        reactClickToComponent(),
        babel({ presets: [reactCompilerPreset()] }),
        tailwindcss(),
    ],
}));
