import {cn} from "@/client/utils/classnames";
import {ExternalLink} from "lucide-react";
import type {MediaType} from "@/shared/utils/enums";
import {Button} from "@/client/components/ui/button";
import {useEffect, useEffectEvent, useRef, useState} from "react";
import {getMediaDefinition} from "@/shared/media-definitions/definition.registry";


interface GoogleCoverSearchProps {
    mediaId: number;
    mediaName: string;
    enabled?: boolean;
    disabled?: boolean;
    className?: string;
    mediaType: MediaType;
    authors?: string | null;
    size?: "default" | "lg";
    onUseCover: (url: string) => void;
}


export function GoogleCoverSearch(props: GoogleCoverSearchProps) {
    const {
        mediaId, mediaType, mediaName, authors, disabled = false, enabled = true,
        size = "default", className, onUseCover
    } = props;

    const requestId = useRef<string | null>(null);
    const [connected, setConnected] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const mediaKey = `${mediaType}:${mediaId}`;

    const receive = useEffectEvent((event: MessageEvent) => {
        if (
            event.source !== window
            || event.origin !== window.location.origin
            || event.data?.source !== "mylists-cover-picker-extension"
        ) {
            return;
        }

        const data = event.data;
        if (data.type === "ready") {
            setConnected(true);
        }

        if (!requestId.current || data.requestId !== requestId.current) return;
        if (data.type === "search-result") {
            setError(data.error ? data.error : null);
        }

        if (data.type !== "cover") return;
        let error: string | null = null;

        if (data.mediaKey !== mediaKey) {
            error = "This search belongs to another media item. Start a new search.";
        }
        else if (disabled) {
            error = "Wait for the current save or refresh to finish, then choose the image again.";
        }
        else if (
            typeof data.imageUrl !== "string" || !URL.canParse(data.imageUrl)
            || !["http:", "https:"].includes(new URL(data.imageUrl).protocol)
        ) {
            error = "Choose an image with an HTTP or HTTPS address.";
        }

        setError(error);
        if (!error) onUseCover(data.imageUrl);

        window.postMessage({
            error,
            ok: !error,
            type: "cover-result",
            requestId: data.requestId,
            source: "mylists-cover-picker-app",
        }, window.location.origin);
    });

    useEffect(() => {
        if (!enabled) return;

        const listener = (event: MessageEvent) => receive(event);

        window.addEventListener("message", listener);
        window.postMessage({ source: "mylists-cover-picker-app", type: "ping" }, window.location.origin);

        return () => {
            requestId.current = null;
            window.removeEventListener("message", listener);
        };
    }, [enabled, mediaKey]);

    return (
        <div className={cn("flex min-w-0 flex-col gap-2", className)}>
            <Button
                size={size}
                type="button"
                variant="outline"
                className="justify-start"
                disabled={disabled || !enabled}
                onClick={() => {
                    const query = [mediaName, authors, getMediaDefinition(mediaType).terminology.entry.singular, "cover"]
                        .filter(Boolean).join(" ");

                    if (!connected) {
                        const url = new URL("https://www.google.com/search");
                        url.searchParams.set("tbm", "isch");
                        url.searchParams.set("q", query);
                        window.open(url.href, "_blank", "noopener,noreferrer");
                        return;
                    }

                    setError(null);
                    requestId.current = crypto.randomUUID();

                    window.postMessage({
                        query,
                        mediaKey,
                        type: "search",
                        requestId: requestId.current,
                        source: "mylists-cover-picker-app",
                    }, window.location.origin);
                }}
            >
                Search Google Images
                <ExternalLink data-icon="inline-end"/>
            </Button>

            <p role="status" className="text-sm text-muted-foreground empty:hidden">
                {error}
            </p>
        </div>
    );
}
