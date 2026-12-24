import {auth} from "@/server/core/auth/auth";
import {createFileRoute} from "@tanstack/react-router";


export const Route = createFileRoute("/api/auth/$")({
    server: {
        handlers: {
            GET: ({ request }) => auth.handler(request),
            POST: ({ request }) => auth.handler(request),
        },
    },
});
