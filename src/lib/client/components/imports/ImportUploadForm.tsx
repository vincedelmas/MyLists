import {cn} from "@/lib/utils/classnames";
import {useQuery} from "@tanstack/react-query";
import {zodResolver} from "@hookform/resolvers/zod";
import {useAuth} from "@/lib/client/hooks/use-auth";
import {captureEvent} from "@/lib/client/analytics";
import {Input} from "@/lib/client/components/ui/input";
import {Badge} from "@/lib/client/components/ui/badge";
import {toast} from "@/lib/client/components/ui/toast";
import {Button} from "@/lib/client/components/ui/button";
import {Link, useNavigate} from "@tanstack/react-router";
import {Controller, FormProvider, useForm} from "react-hook-form";
import {ImportJobStatus, type ImportMediaType, MediaType} from "@/lib/utils/enums";
import {useCallback, useEffect, useId, useRef, useState} from "react";
import {MainThemeIcon} from "@/lib/client/components/general/MainIcons";
import {formatBytes, formatNumber} from "@/lib/utils/formatting/number";
import {resolveMediaTypeActive} from "@/lib/utils/media/list-activation";
import {AlertTriangle, Clock3, FileJson, Loader2, Tv, UploadCloud, X} from "lucide-react";
import {allUserJobsOptions} from "@/lib/client/react-query/query-options";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";
import {Field, FieldError, FieldGroup, FieldLabel} from "@/lib/client/components/ui/field";
import {Alert, AlertAction, AlertDescription, AlertTitle} from "@/lib/client/components/ui/alert";
import {useCreateImportJobMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {type ImportSearch, ImportUploadFormValues, importUploadSchema} from "@/lib/schemas/imports.schema";
import {IMPORT_CONVERTER_URL, MAX_IMPORT_FILE_SIZE, MAX_IMPORT_ROWS, MYLISTS_IMPORT_VERSION} from "@/lib/utils/constants";
import {formatImportJobStatus, formatImportMediaType, formatImportSource, isImportJobActive} from "@/lib/client/components/imports/import-formatting";


const MEDIA_TYPE_ORDER: readonly ImportMediaType[] = [
    MediaType.MOVIES,
    MediaType.SERIES,
    MediaType.ANIME,
    "tv",
    MediaType.GAMES,
    MediaType.BOOKS,
    MediaType.MANGA,
];

const VALID_IMPORT_MEDIA_TYPES = new Set<string>(MEDIA_TYPE_ORDER);

const OPTIONAL_MEDIA_TYPES: readonly MediaType[] = [
    MediaType.ANIME,
    MediaType.GAMES,
    MediaType.BOOKS,
    MediaType.MANGA,
];

const INVALID_ENVELOPE_MESSAGE =
    `Not a MyLists JSON v${MYLISTS_IMPORT_VERSION} file. Export from Settings > Content & Lists or convert your export using the Import Converter above.`;

const DEV_LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

const DEV_CONVERTER_ORIGINS = [
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
] as const;


type ImportFilePreview = {
    status: "valid";
    source: string;
    totalItems: number;
    unknownCount: number;
    counts: Partial<Record<ImportMediaType, number>>;
} | {
    message: string;
    status: "invalid";
};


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


const inspectImportFile = async (file: File): Promise<ImportFilePreview> => {
    let raw: unknown;
    try {
        raw = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
    }
    catch {
        return { status: "invalid", message: "This file does not contain valid JSON." };
    }

    const envelope = raw && typeof raw === "object" && !Array.isArray(raw)
        ? raw as Record<string, unknown>
        : null;

    if (!envelope || envelope.formatVersion !== MYLISTS_IMPORT_VERSION || !Array.isArray(envelope.items)) {
        return { status: "invalid", message: INVALID_ENVELOPE_MESSAGE };
    }

    const source = envelope.source === undefined
        ? "mylists"
        : typeof envelope.source === "string"
            ? envelope.source.trim()
            : "";

    if (!source || source.length > 50) {
        return { status: "invalid", message: INVALID_ENVELOPE_MESSAGE };
    }

    if (envelope.items.length === 0) {
        return { status: "invalid", message: "This file contains no items to import." };
    }

    if (envelope.items.length > MAX_IMPORT_ROWS) {
        return {
            status: "invalid",
            message: `This file contains ${formatNumber(envelope.items.length)} items, exceeding the ${formatNumber(MAX_IMPORT_ROWS)} item limit.`,
        };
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

    return {
        counts,
        source,
        unknownCount,
        status: "valid",
        totalItems: envelope.items.length,
    };
};


export function ImportUploadForm() {
    const fieldId = useId();
    const navigate = useNavigate();
    const { currentUser } = useAuth();
    const previewRequestIdRef = useRef(0);
    const createMutation = useCreateImportJobMutation();
    const [isDragging, setIsDragging] = useState(false);

    const { data: importJobs = [] } = useQuery(allUserJobsOptions());
    const [fromConverter, setFromConverter] = useState(false);
    const [fileInputResetKey, setFileInputResetKey] = useState(0);
    const [filePreview, setFilePreview] = useState<ImportFilePreview | null>(null);
    const form = useForm<ImportUploadFormValues>({ resolver: zodResolver(importUploadSchema) });
    const { reset, setValue } = form;

    const { isSubmitting } = form.formState;
    const selectedFile = form.watch("file");
    const activeJob = importJobs.find((job) => isImportJobActive(job.status));

    useEffect(() => {
        captureEvent("import_opened", {});
    }, []);

    const clearSelectedFile = useCallback(() => {
        previewRequestIdRef.current++;
        reset();
        setFilePreview(null);
        setFromConverter(false);
        setFileInputResetKey((key) => key + 1);
    }, [reset]);

    const handleFileSelected = useCallback((file: File, receivedFromConverter = false) => {
        const requestId = ++previewRequestIdRef.current;
        setFromConverter(receivedFromConverter);
        setFilePreview(null);
        setValue("file", file, { shouldValidate: true });

        if (!importUploadSchema.safeParse({ file }).success) return;

        void inspectImportFile(file).then((preview) => {
            if (previewRequestIdRef.current === requestId) {
                setFilePreview(preview);
            }
        });
    }, [setValue]);

    useEffect(() => {
        const readyOrigins = getConverterReadyOrigins();
        const isAllowedOrigin = (origin: string) =>
            readyOrigins.has(origin) || (import.meta.env.DEV && DEV_LOCALHOST_ORIGIN_RE.test(origin));

        const handleMessage = (event: MessageEvent) => {
            if (!isAllowedOrigin(event.origin)) return;
            if (!event.data || typeof event.data !== "object") return;

            const payload = event.data as { type?: unknown; filename?: unknown; json?: unknown };
            if (payload.type !== "mylists:import-json" || typeof payload.json !== "string" || !payload.json) return;

            const rawName = typeof payload.filename === "string" ? payload.filename.trim() : "";
            const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "") || "mylists-import.json";
            const filename = safeName.toLowerCase().endsWith(".json") ? safeName : `${safeName}.json`;
            const file = new File([payload.json], filename, { type: "application/json" });

            handleFileSelected(file, true);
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
    }, [handleFileSelected]);

    const handleSubmit = async (values: ImportUploadFormValues) => {
        try {
            const formData = new FormData();
            formData.set("file", values.file);

            const result = await createMutation.mutateAsync({ data: formData });
            captureEvent("import_submitted", { source: result.source });
            if (isImportJobActive(result.status)) {
                toast.add({ title: `Import #${result.jobId} queued.`, type: "success" });
            }

            await navigate({
                to: ".",
                resetScroll: false,
                search: (prev: ImportSearch) => ({ ...prev, page: 1, jobId: result.jobId }),
            });

            clearSelectedFile();
        }
        catch {
            // Mutation errors are shown by global handler. Keep file for retry
        }
    };

    const disabledMediaTypes = filePreview?.status === "valid"
        ? OPTIONAL_MEDIA_TYPES.filter(mt => (filePreview.counts[mt] ?? 0) > 0 && !resolveMediaTypeActive(currentUser?.settings, mt))
        : [];

    const presentMediaTypes = filePreview?.status === "valid"
        ? MEDIA_TYPE_ORDER.filter((mt) => (filePreview.counts[mt] ?? 0) > 0)
        : [];

    const isActiveJobRunning = activeJob?.status === ImportJobStatus.PROCESSING || activeJob?.status === ImportJobStatus.PARSING;
    const showUploadControls = !activeJob || Boolean(selectedFile);

    return (
        <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col gap-4">
                <div>
                    <h3 className="text-lg font-bold">
                        Upload MyLists JSON File
                    </h3>
                    <p className="text-sm text-muted-foreground">
                        JSON files only, up to {MAX_IMPORT_FILE_SIZE / 1048576} MB and {formatNumber(MAX_IMPORT_ROWS)} items per file.
                    </p>
                </div>

                {activeJob &&
                    <Alert variant="branded">
                        {isActiveJobRunning
                            ? <Loader2 className="animate-spin text-brand"/>
                            : <Clock3 className="text-brand"/>
                        }
                        <AlertTitle>
                            Job #{activeJob.id} ({formatImportSource(activeJob.source)}) is{" "}
                            {formatImportJobStatus(activeJob.status, activeJob.nextAttemptAt).toLowerCase()}
                        </AlertTitle>
                        <AlertDescription>
                            Only one import can run at a time. Follow its progress below — you can upload another file once it finishes.
                        </AlertDescription>
                    </Alert>
                }

                {showUploadControls &&
                    <FieldGroup>
                        <Controller
                            name="file"
                            control={form.control}
                            render={({ field: { onChange: _onChange, value: _value, ...field }, fieldState }) => (
                                <Field data-invalid={fieldState.invalid} data-disabled={isSubmitting}>
                                    <FieldLabel
                                        htmlFor={`${fieldId}-file`}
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
                                            if (droppedFile) handleFileSelected(droppedFile);
                                        }}
                                        className={cn(
                                            "group flex min-h-40 w-full cursor-pointer flex-col items-center justify-center rounded-xl border " +
                                            "border-dashed border-muted-foreground/60 bg-background/40 p-6 text-center transition " +
                                            "hover:border-brand hover:bg-brand/5",
                                            isDragging && "border-brand bg-brand/10 ring-2 ring-brand/25",
                                        )}
                                    >
                                        <UploadCloud
                                            className={cn(
                                                "mb-2 size-8 text-muted-foreground transition group-hover:text-brand",
                                                isDragging && "text-brand",
                                            )}
                                        />

                                        <span className="text-sm font-medium">
                                            {isDragging
                                                ? "Drop your JSON file here"
                                                : selectedFile
                                                    ? selectedFile.name
                                                    : "Drop a MyLists JSON file here, or click to browse"
                                            }
                                        </span>

                                        <span className="mt-1 text-xs text-muted-foreground">
                                            {selectedFile
                                                ? `${formatBytes(selectedFile.size)} · Drop or click to replace`
                                                : `Supports MyLists JSON v${MYLISTS_IMPORT_VERSION} exports and converted files`
                                            }
                                        </span>

                                        <Input
                                            key={fileInputResetKey}
                                            {...field}
                                            type="file"
                                            className="sr-only"
                                            id={`${fieldId}-file`}
                                            disabled={isSubmitting}
                                            accept=".json,application/json,text/plain"
                                            aria-invalid={fieldState.invalid}
                                            onChange={(ev) => {
                                                const nextFile = ev.target.files?.[0];
                                                if (nextFile) handleFileSelected(nextFile);
                                            }}
                                        />
                                    </FieldLabel>
                                    {fieldState.error &&
                                        <div className="flex items-center justify-between gap-2">
                                            <FieldError errors={[fieldState.error]}/>
                                            {selectedFile &&
                                                <Button
                                                    size="xs"
                                                    type="button"
                                                    variant="ghost"
                                                    disabled={isSubmitting}
                                                    onClick={clearSelectedFile}
                                                    className="shrink-0 text-muted-foreground"
                                                >
                                                    <X data-icon="inline-start"/>
                                                    Clear
                                                </Button>
                                            }
                                        </div>
                                    }
                                </Field>
                            )}
                        />
                    </FieldGroup>
                }

                {selectedFile && filePreview?.status === "valid" &&
                    <div className="space-y-3 rounded-xl border bg-muted/25 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                                <FileJson className="size-4 shrink-0 text-brand"/>
                                <span className="font-medium">
                                    {formatImportSource(filePreview.source)}
                                </span>
                                <span className="text-muted-foreground">
                                    · <span className="tabular-nums">{formatNumber(filePreview.totalItems)}</span>{" "}
                                    item{filePreview.totalItems === 1 ? "" : "s"}
                                </span>
                                {fromConverter &&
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
                                onClick={clearSelectedFile}
                                className="text-muted-foreground"
                            >
                                <X data-icon="inline-start"/>
                                Clear
                            </Button>
                        </div>

                        {(presentMediaTypes.length > 0 || filePreview.unknownCount > 0) &&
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
                                            {formatNumber(filePreview.counts[mt] ?? 0)}
                                        </span>
                                    </span>
                                ))}
                                {filePreview.unknownCount > 0 &&
                                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
                                        Unrecognized type
                                        <span className="tabular-nums">
                                            {formatNumber(filePreview.unknownCount)}
                                        </span>
                                    </span>
                                }
                            </div>
                        }
                    </div>
                }

                {selectedFile && filePreview?.status === "invalid" &&
                    <Alert variant="destructive">
                        <AlertTriangle/>
                        <AlertTitle>Invalid import file</AlertTitle>
                        <AlertDescription>
                            {filePreview.message}
                        </AlertDescription>
                        <AlertAction>
                            <Button
                                size="xs"
                                type="button"
                                variant="ghost"
                                disabled={isSubmitting}
                                onClick={clearSelectedFile}
                            >
                                <X data-icon="inline-start"/>
                                Clear
                            </Button>
                        </AlertAction>
                    </Alert>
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

                {showUploadControls &&
                    <FormSubmitButton
                        isLoading={isSubmitting}
                        icon={<UploadCloud data-icon="inline-start"/>}
                        disabled={Boolean(activeJob) || filePreview?.status !== "valid"}
                    >
                        Import File
                    </FormSubmitButton>
                }
            </form>
        </FormProvider>
    );
}
