import {Generator, getConfig} from "@tanstack/router-generator";


// Match router options configured in vite.config.ts
const config = getConfig({
    semicolons: true,
    quoteStyle: "double",
    routesDirectory: "./src/client/routes",
    generatedRouteTree: "./src/client/routeTree.gen.ts",
}, process.cwd());


await new Generator({ config, root: process.cwd() }).run();
