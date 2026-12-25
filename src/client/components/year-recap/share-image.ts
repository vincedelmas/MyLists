import {useEffect, useState} from "react";
import {saveAsFile} from "@/client/utils/file-download";


export const useObjectUrl = (file: Blob | null) => {
    const [entry, setEntry] = useState<{ file: Blob; url: string } | null>(null);

    useEffect(() => {
        if (!file) return;

        const url = URL.createObjectURL(file);
        setEntry({ file, url });

        return () => {
            URL.revokeObjectURL(url);
        };
    }, [file]);

    return file && entry?.file === file ? entry.url : null;
};


export const downloadYearRecapImage = (file: File) => {
    saveAsFile(file, file.name, file.type || "image/png");
};


export const canShareYearRecapImage = () => {
    if (typeof window === "undefined" || !window.isSecureContext || !navigator.share || !navigator.canShare) return false;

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
