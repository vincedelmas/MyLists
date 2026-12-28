import {saveAsFile} from "@/client/utils/file-download";


export const downloadYearRecapImage = (file: File) => {
    saveAsFile(file, file.name, file.type || "image/png");
};


export const canShareYearRecapImage = () => {
    if (!window.isSecureContext || !navigator.share || !navigator.canShare) return false;

    return navigator.canShare({
        files: [new File([new Uint8Array()], "mylists-recap.png", { type: "image/png" })],
    });
};


export const shareYearRecapImage = async (file: File, title = "MyLists year recap") => {
    if (!canShareYearRecapImage()) return "unsupported" as const;

    try {
        await navigator.share({ files: [file], title });
        return "shared" as const;
    }
    catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return "cancelled" as const;
        return "failed" as const;
    }
};
