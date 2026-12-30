import * as z from "zod";
import "@/client/styles.css";
import {getRouter} from "@/client/router";
import {createRoot} from "react-dom/client";
import {RouterProvider} from "@tanstack/react-router";


// Avoid `new Function` JIT compilation in strict CSP browsers without 'unsafe-eval'
z.config({ jitless: true });

const router = getRouter();
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);
