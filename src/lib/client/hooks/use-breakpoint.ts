import {useSyncExternalStore} from "react";


const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;
const stores = new Map<keyof typeof BREAKPOINTS, { query: MediaQueryList; subscribe: (cb: () => void) => () => void }>();


export function useBreakpoint(key: keyof typeof BREAKPOINTS) {
    let store = stores.get(key);

    if (!store) {
        const query = window.matchMedia(`(max-width: ${BREAKPOINTS[key] - 1}px)`);
        store = {
            query,
            subscribe: (cb) => {
                query.addEventListener("change", cb);
                return () => query.removeEventListener("change", cb);
            },
        };
        stores.set(key, store);
    }

    return useSyncExternalStore(store.subscribe, () => store.query.matches);
}
