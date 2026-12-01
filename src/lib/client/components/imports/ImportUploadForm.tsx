import {cn} from "@/lib/utils/classnames";
import {Link} from "@tanstack/react-router";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {captureEvent} from "@/lib/client/analytics";
import {Badge} from "@/lib/client/components/ui/badge";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {importUploadSchema} from "@/lib/schemas/imports.schema";
import {type ImportMediaType, MediaType} from "@/lib/utils/enums";
import {useCallback, useEffect, useId, useRef, useState} from "react";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {formatBytes, formatNumber} from "@/lib/utils/formatting/number";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {AlertTriangle, FileJson, Tv, UploadCloud, X} from "lucide-react";
import {LoadingButton} from "@/lib/client/components/general/LoadingButton";
import {Alert, AlertAction, AlertDescription, AlertTitle} from "@/lib/client/components/ui/alert";
import {useCreateImportJobMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {IMPORT_CONVERTER_URL, MAX_IMPORT_FILE_SIZE, MAX_IMPORT_ROWS, MYLISTS_IMPORT_VERSION} from "@/lib/utils/constants";
import {formatImportMediaType, formatImportSource, isImportJobActive} from "@/lib/client/components/imports/import-formatting";


const MEDIA_TYPE_ORDER: readonly ImportMediaType[] = [
    MediaType.MOVIES,
    MediaType.SERIES,
    MediaType.ANIME,
    "tv",
    MediaType.GAMES,
    MediaType.BOOKS,
    MediaType.MANGA,
];


const DEV_CONVERTER_ORIGINS = [
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
] as const;


const VALID_IMPORT_MEDIA_TYPES = new Set<string>(MEDIA_TYPE_ORDER);
const DEV_LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
const OPTIONAL_MEDIA_TYPES: readonly MediaType[] = [MediaType.ANIME, MediaType.GAMES, MediaType.BOOKS, MediaType.MANGA];

const INVALID_ENVELOPE_MESSAGE =
    `Not a MyLists JSON v${MYLISTS_IMPORT_VERSION} file. Export from Settings > Content & Lists or convert your export using the Import Converter above.`;


interface ImportFilePreview {
    source: string;
    totalItems: number;
    unknownCount: number;
    counts: Partial<Record<ImportMediaType, number>>;
}

interface FileSelection {
    file: File;
    error: string | null;
    fromConverter: boolean;
    preview: ImportFilePreview | null;
}


const getConverterReadyOrigins = () => {
    const origins = new Set<string>(import.meta.env.DEV ? DEV_CONVERTER_ORIGINS : []);
    try {
        origins.add(new URL(IMPORT_CONVERTER_URL).origin);
    }
    catch {
        // Ignore malformed URL
    }
    return origins;
};


const inspectImportFile = async (file: File): Promise<{ preview: ImportFilePreview } | { error: string }> => {
    let raw: unknown;
    try {
        raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    }
    catch {
        return { error: "This file does not contain valid JSON." };
    }

    const envelope = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!envelope || envelope.formatVersion !== MYLISTS_IMPORT_VERSION || !Array.isArray(envelope.items)) {
        return { error: INVALID_ENVELOPE_MESSAGE };
    }

    const source = envelope.source === undefined
        ? "mylists"
        : typeof envelope.source === "string" ? envelope.source.trim() : "";

    if (!source || source.length > 50) {
        return { error: INVALID_ENVELOPE_MESSAGE };
    }

    if (envelope.items.length === 0) {
        return { error: "This file contains no items to import." };
    }

    if (envelope.items.length > MAX_IMPORT_ROWS) {
        return { error: `This file contains ${formatNumber(envelope.items.length)} items, exceeding the ${formatNumber(MAX_IMPORT_ROWS)} item limit.` };
    }

    const counts: Partial<Record<ImportMediaType, number>> = {};
    let unknownCount = 0;

    for (const item of envelope.items) {
        const mediaType = item && typeof item === "object" && !Array.isArray(item)
            ? (item as Record<string, unknown>).mediaType
            : null;

        if (typeof mediaType === "string" && VALID_IMPORT_MEDIA_TYPES.has(mediaType.trim())) {
            const normalized = mediaType.trim() as ImportMediaType;
            counts[normalized] = (counts[normalized] ?? 0) + 1;
        }
        else {
            unknownCount++;
        }
    }

    return { preview: { counts, source, unknownCount, totalItems: envelope.items.length } };
};


export function ImportUploadForm() {
    const inputId = useId();
    const { currentUser } = useAuth();
    const requestIdRef = useRef(0);
    const createMutation = useCreateImportJobMutation();
    const inputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [selection, setSelection] = useState<FileSelection | null>(null);

    const isSubmitting = createMutation.isPending;

    useEffect(() => {
        captureEvent("import_opened", {});
    }, []);

    const clearSelection = () => {
        requestIdRef.current++;
        setSelection(null);
        if (inputRef.current) inputRef.current.value = "";
    };

    const selectFile = useCallback((file: File, fromConverter = false) => {
        const requestId = ++requestIdRef.current;
        const parsed = importUploadSchema.safeParse({ file });

        if (!parsed.success) {
            setSelection({ file, fromConverter, preview: null, error: parsed.error.issues[0]?.message ?? "Invalid JSON file." });
            return;
        }

        setSelection({ file, fromConverter, preview: null, error: null });

        void inspectImportFile(file).then((result) => {
            if (requestIdRef.current !== requestId) return;
            setSelection({
                file,
                fromConverter,
                error: "error" in result ? result.error : null,
                preview: "preview" in result ? result.preview : null,
            });
        });
    }, []);

    useEffect(() => {
        const readyOrigins = getConverterReadyOrigins();
        const isAllowedOrigin = (origin: string) =>
            readyOrigins.has(origin) || (import.meta.env.DEV && DEV_LOCALHOST_ORIGIN_RE.test(origin));

        const handleMessage = (event: MessageEvent) => {
            if (!isAllowedOrigin(event.origin) || !event.data || typeof event.data !== "object") return;

            const payload = event.data as { type?: unknown; filename?: unknown; json?: unknown };
            if (payload.type !== "mylists:import-json" || typeof payload.json !== "string" || !payload.json) return;

            const rawName = typeof payload.filename === "string" ? payload.filename.trim() : "";
            const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "") || "mylists-import.json";
            const filename = safeName.toLowerCase().endsWith(".json") ? safeName : `${safeName}.json`;

            selectFile(new File([payload.json], filename, { type: "application/json" }), true);
            toast.add({ title: `Loaded ${filename} from Import Converter.`, type: "info" });

            if (event.source && "postMessage" in event.source) {
                try {
                    (event.source as Window).postMessage({ type: "mylists:import-received", filename }, event.origin);
                }
                catch {
                    // Ignore cross-window ack failures
                }
            }
        };

        window.addEventListener("message", handleMessage);

        if (window.opener && window.opener !== window) {
            for (const origin of readyOrigins) {
                try {
                    (window.opener as Window).postMessage({ type: "mylists:import-ready" }, origin);
                }
                catch {
                    // Opener may belong to another origin or be unavailable
                }
            }
        }

        return () => window.removeEventListener("message", handleMessage);
    }, [selectFile]);

    const handleSubmit = async () => {
        if (!selection?.preview || isSubmitting) return;

        try {
            const formData = new FormData();
            formData.set("file", selection.file);

            const result = await createMutation.mutateAsync({ data: formData });
            captureEvent("import_submitted", { source: result.source });

            if (isImportJobActive(result.status)) {
                toast.add({ title: "Import queued.", type: "success" });
            }

            clearSelection();
        }
        catch {
            // Mutation errors are shown by global handler. Keep file for retry
        }
    };

    const preview = selection?.preview ?? null;
    const presentMediaTypes = preview ? MEDIA_TYPE_ORDER.filter((mt) => (preview.counts[mt] ?? 0) > 0) : [];

    const disabledMediaTypes = preview
        ? OPTIONAL_MEDIA_TYPES.filter(mt => (preview.counts[mt] ?? 0) > 0 && !resolveMediaTypeActive(currentUser?.settings, mt))
        : [];

    return (
        <form
            className="flex flex-col gap-4"
            onSubmit={(ev) => {
                ev.preventDefault();
                void handleSubmit();
            }}
        >
            <label
                htmlFor={inputId}
                onDragOver={(ev) => {
                    if (!ev.dataTransfer.types.includes("Files")) return;
                    ev.preventDefault();
                    ev.dataTransfer.dropEffect = "copy";
                    if (!isSubmitting) setIsDragging(true);
                }}
                onDragLeave={(ev) => {
                    if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) {
                        setIsDragging(false);
                    }
                }}
                onDrop={(ev) => {
                    if (!ev.dataTransfer.types.includes("Files")) return;
                    ev.preventDefault();
                    setIsDragging(false);
                    if (isSubmitting) return;
                    const droppedFile = ev.dataTransfer.files?.[0];
                    if (droppedFile) selectFile(droppedFile);
                }}
                className={cn(
                    "group flex min-h-40 w-full cursor-pointer flex-col items-center justify-center rounded-xl border " +
                    "border-dashed border-muted-foreground/50 bg-background/40 p-6 text-center transition " +
                    "hover:border-brand hover:bg-brand/5",
                    isDragging && "border-brand bg-brand/10 ring-2 ring-brand/25",
                    isSubmitting && "pointer-events-none opacity-60",
                )}
            >
                <UploadCloud className={cn("mb-2 size-8 text-muted-foreground transition group-hover:text-brand", isDragging && "text-brand")}/>
                <span className="text-sm font-medium">
                    {isDragging
                        ? "Drop your JSON file here"
                        : selection
                            ? selection.file.name : "Drop a MyLists JSON file here, or click to browse"
                    }
                </span>
                <span className="mt-1 text-xs text-muted-foreground">
                    {selection
                        ? `${formatBytes(selection.file.size)} · Drop or click to replace`
                        : `JSON v${MYLISTS_IMPORT_VERSION} · up to ${MAX_IMPORT_FILE_SIZE / 1048576} MB and ${formatNumber(MAX_IMPORT_ROWS)} items`
                    }
                </span>
                <input
                    id={inputId}
                    type="file"
                    ref={inputRef}
                    className="sr-only"
                    disabled={isSubmitting}
                    accept=".json,application/json,text/plain"
                    onChange={(ev) => {
                        const nextFile = ev.target.files?.[0];
                        if (nextFile) selectFile(nextFile);
                    }}
                />
            </label>

            {selection?.error &&
                <Alert variant="destructive">
                    <AlertTriangle/>
                    <AlertTitle>
                        Invalid import file
                    </AlertTitle>
                    <AlertDescription>
                        {selection.error}
                    </AlertDescription>
                    <AlertAction>
                        <Button size="xs" type="button" variant="ghost" disabled={isSubmitting} onClick={clearSelection}>
                            <X data-icon="inline-start"/>
                            Clear
                        </Button>
                    </AlertAction>
                </Alert>
            }

            {preview &&
                <div className="space-y-3 rounded-xl border bg-muted/25 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                            <FileJson className="size-4 shrink-0 text-brand"/>
                            <span className="font-medium">
                                {formatImportSource(preview.source)}
                            </span>
                            <span className="text-muted-foreground">
                                · <span className="tabular-nums">{formatNumber(preview.totalItems)}</span>{" "}
                                item{preview.totalItems === 1 ? "" : "s"}
                            </span>
                            {selection?.fromConverter &&
                                <Badge variant="info">
                                    From Import Converter
                                </Badge>
                            }
                        </div>

                        <Button
                            size="xs"
                            type="button"
                            variant="ghost"
                            disabled={isSubmitting}
                            onClick={clearSelection}
                            className="text-muted-foreground"
                        >
                            <X data-icon="inline-start"/>
                            Clear
                        </Button>
                    </div>

                    {(presentMediaTypes.length > 0 || preview.unknownCount > 0) &&
                        <div className="flex flex-wrap gap-2">
                            {presentMediaTypes.map((mt) => (
                                <span
                                    key={mt}
                                    className="inline-flex items-center gap-1.5 rounded-lg border bg-background/70 px-2.5 py-1 text-xs font-medium"
                                >
                                    {mt === "tv"
                                        ? <Tv className="size-3.5 text-muted-foreground"/>
                                        : <MainThemeIcon type={mt} size={14}/>
                                    }
                                    {formatImportMediaType(mt)}
                                    <span className="tabular-nums text-muted-foreground">
                                        {formatNumber(preview.counts[mt] ?? 0)}
                                    </span>
                                </span>
                            ))}
                            {preview.unknownCount > 0 &&
                                <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-2.5
                                py-1 text-xs font-medium text-warning">
                                    Unrecognized type
                                    <span className="tabular-nums">
                                        {formatNumber(preview.unknownCount)}
                                    </span>
                                </span>
                            }
                        </div>
                    }
                </div>
            }

            {disabledMediaTypes.length > 0 &&
                <Alert variant="warning">
                    <AlertTriangle/>
                    <AlertTitle>
                        Disabled media lists in this file
                    </AlertTitle>
                    <AlertDescription>
                        {disabledMediaTypes.map((mt) => formatImportMediaType(mt)).join(", ")}{" "}
                        {disabledMediaTypes.length === 1 ? "is" : "are"} currently disabled on your profile. These items
                        will still be imported, but won&apos;t appear until you enable them in{" "}
                        <Link to="/settings/content-lists">Content &amp; Lists</Link>.
                    </AlertDescription>
                </Alert>
            }

            {preview &&
                <LoadingButton type="submit" isLoading={isSubmitting} icon={<UploadCloud data-icon="inline-start"/>}>
                    Start Import
                </LoadingButton>
            }
        </form>
    );
}
