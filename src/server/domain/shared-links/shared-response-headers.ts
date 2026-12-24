import {setResponseHeader} from "@tanstack/react-start/server";
import {SHARED_LINK_RESPONSE_HEADERS} from "@/shared/schemas/shared-links.schema";


export const applySharedResponseHeaders = () => {
    setResponseHeader("X-Robots-Tag", SHARED_LINK_RESPONSE_HEADERS["X-Robots-Tag"]);
    setResponseHeader("Cache-Control", SHARED_LINK_RESPONSE_HEADERS["Cache-Control"]);
    setResponseHeader("Referrer-Policy", SHARED_LINK_RESPONSE_HEADERS["Referrer-Policy"]);
};
