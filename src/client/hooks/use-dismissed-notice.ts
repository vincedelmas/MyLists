import {useSyncExternalStore} from "react";


const listeners = new Set<() => void>();


const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
    };
};


export const useDismissedNotice = (storageKey: string) => {
    const isDismissed = useSyncExternalStore(
        subscribe,
        () => !storageKey || localStorage.getItem(storageKey) === "dismissed",
        () => true,
    );

    const dismiss = () => {
        if (!storageKey) return;
        localStorage.setItem(storageKey, "dismissed");
        for (const listener of listeners) {
            listener();
        }
    };

    return {
        dismiss,
        isVisible: !isDismissed,
    };
};
