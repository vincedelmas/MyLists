import {orpc} from "@/client/rpc/client";
import {useRouter} from "@tanstack/react-router";
import {useAuth} from "@/client/hooks/use-auth";
import {hashKey, useQueryClient} from "@tanstack/react-query";
import {useEffect, useEffectEvent, useRef} from "react";


const AUTH_SYNC_STORAGE_KEY = "mylists:auth-sync";


export function AuthSessionSync() {
    const router = useRouter();
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();
    const currentUserId = currentUser?.id ?? null;
    const previousUserIdRef = useRef<number | null | undefined>(undefined);

    const broadcastAuthChange = (userId: number | null | undefined) => {
        try {
            localStorage.setItem(AUTH_SYNC_STORAGE_KEY, JSON.stringify({ userId }));
        }
        catch {
            // Best-effort cross-tab sync. Browsers can block localStorage in private or restricted modes.
        }
    };

    useEffect(() => {
        const previousUserId = previousUserIdRef.current;
        const isInitialSync = previousUserId === undefined;

        if (isInitialSync) {
            previousUserIdRef.current = currentUserId;
            if (currentUserId) broadcastAuthChange(currentUserId);
            return;
        }

        if (previousUserId === currentUserId) return;
        previousUserIdRef.current = currentUserId;
        broadcastAuthChange(currentUserId);
    }, [currentUserId]);

    const onStorage = useEffectEvent(async (event: StorageEvent) => {
        if (event.key !== AUTH_SYNC_STORAGE_KEY || !event.newValue) return;
        if (event.newValue === JSON.stringify({ userId: currentUserId })) return;

        const authQueryOptions = orpc.auth.getCurrentUser.queryOptions();
        const authQueryHash = hashKey(authQueryOptions.queryKey);

        await queryClient.query({ ...authQueryOptions, staleTime: 0 });
        await queryClient.cancelQueries({ predicate: (query) => query.queryHash !== authQueryHash });

        queryClient.removeQueries({ predicate: (query) => query.queryHash !== authQueryHash });
        await router.invalidate();
    });

    useEffect(() => {
        const handleStorage = (event: StorageEvent) => void onStorage(event);
        window.addEventListener("storage", handleStorage);

        return () => {
            window.removeEventListener("storage", handleStorage);
        };
    }, []);

    return null;
}
