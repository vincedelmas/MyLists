import {useEffect, useState} from "react";


export const useObjectUrl = (file: Blob | null | undefined) => {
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
