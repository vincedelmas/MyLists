import {useRef} from "react";
import {useBlocker} from "@tanstack/react-router";
import {ConfirmOptions, requestConfirm} from "@/lib/client/hooks/use-confirm";


interface UseConfirmBlockerOptions extends ConfirmOptions {
    when: boolean;
}


export const useConfirmBlocker = ({ when, ...confirmOptions }: UseConfirmBlockerOptions) => {
    const pendingRef = useRef<Promise<boolean> | null>(null);
    const currentRef = useRef({ when, confirmOptions });

    currentRef.current = { when, confirmOptions };

    useBlocker({
        withResolver: false,
        enableBeforeUnload: () => currentRef.current.when,
        shouldBlockFn: async () => {
            const current = currentRef.current;
            if (!current.when) return false;

            if (!pendingRef.current) {
                pendingRef.current = requestConfirm(current.confirmOptions)
                    .catch((error: unknown) => {
                        console.error("Unable to request navigation confirmation:", error);
                        return false;
                    })
                    .finally(() => pendingRef.current = null);
            }

            const confirmed = await pendingRef.current;
            return !confirmed;
        },
    });
}
