import {clientEnv} from "@/env/client";
import {serverEnv} from "@/env/server";
import {CoverType} from "@/lib/types/media-common.types";


export const getImageUrl = (coverType: CoverType, value = "default.jpg") => {
    const imageFilename = getImageFilename(value);
    return `${clientEnv.VITE_BASE_URL}/${serverEnv.UPLOADS_DIR_NAME}/${coverType}/${imageFilename}`;
};


export const getImageFilename = (value: string) => {
    try {
        const url = new URL(value);
        return url.pathname.split("/").pop() || "default.jpg";
    }
    catch {
        return value.split(/[\\/]/).pop()?.split("?")[0]?.split("#")[0] || "default.jpg";
    }
};


export const getTmdbBackdropUrl = (backdropPath: string | null | undefined) => {
    return backdropPath ? `https://image.tmdb.org/t/p/w1280${backdropPath}` : null;
};
