import "@/client/styles.css";
import {createRoot} from "react-dom/client";
import {RouterProvider} from "@tanstack/react-router";
import {getRouter} from "@/client/router";


if (import.meta.env.DEV) {
    await import("vite-plugin-react-click-to-component/client");
}


const router = getRouter();
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);
