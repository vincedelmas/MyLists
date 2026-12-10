import {type ReactNode, useSyncExternalStore} from "react";


export interface ConfirmOptions {
    title: ReactNode;
    content?: ReactNode;
    requireText?: string;
    cancelLabel?: ReactNode;
    description?: ReactNode;
    confirmLabel?: ReactNode;
    onConfirm?: () => Promise<unknown>;
    variant?: "default" | "destructive";
}


interface ConfirmState {
    open: boolean;
    pending: boolean;
    inputValue: string;
    options: ConfirmOptions | null;
}


const initialState: ConfirmState = {
    open: false,
    options: null,
    pending: false,
    inputValue: "",
};

let state: ConfirmState = initialState;
const listeners = new Set<() => void>();
let pendingResolve: ((confirmed: boolean) => void) | null = null;


const setState = (updater: (current: ConfirmState) => ConfirmState) => {
    state = updater(state);
    for (const listener of listeners) {
        listener();
    }
};


const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};


const settleConfirm = (confirmed: boolean) => {
    const resolve = pendingResolve;

    // AlertDialogAction/Cancel and onOpenChange may both call settle
    if (!resolve) return;

    pendingResolve = null;

    // Preserve options and input during closing animation
    setState((current) => ({ ...current, open: false, pending: false }));

    resolve(confirmed);
};


export const requestConfirm = (options: ConfirmOptions) => {
    if (pendingResolve) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
        pendingResolve = resolve;

        setState(() => ({
            open: true,
            pending: false,
            inputValue: "",
            options: {
                variant: "default",
                cancelLabel: "Cancel",
                confirmLabel: "Confirm",
                ...options,
            },
        }));
    });
};


const confirmActions = {
    confirm: async () => {
        const { pending, options } = state;

        if (pending) return;
        if (!options?.onConfirm) return settleConfirm(true);

        setState((current) => ({ ...current, pending: true }));

        try {
            await options.onConfirm();
            settleConfirm(true);
        }
        catch {
            // Mutation error feedback owned by caller, leave dialog open for retry
            setState((current) => ({ ...current, pending: false }));
        }
    },

    cancel: () => {
        if (!state.pending) {
            settleConfirm(false);
        }
    },

    setInputValue: (inputValue: string) => {
        setState((current) => ({ ...current, inputValue }));
    },
};


export const useConfirm = () => {
    return requestConfirm;
};


export function useConfirmState() {
    const currentState = useSyncExternalStore(subscribe, () => state, () => initialState);

    return {
        ...currentState,
        cancel: confirmActions.cancel,
        confirm: confirmActions.confirm,
        setInputValue: confirmActions.setInputValue,
    };
}
