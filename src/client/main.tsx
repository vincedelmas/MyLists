import "@/client/styles.css";
import {getRouter} from "@/client/router";
import {createRoot} from "react-dom/client";
import {RouterProvider} from "@tanstack/react-router";


const router = getRouter();
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);
