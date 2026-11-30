import {useEffect, useId, useState} from "react";
import {UploadCloud} from "lucide-react";
import {useNavigate} from "@tanstack/react-router";
import {zodResolver} from "@hookform/resolvers/zod";
import {captureEvent} from "@/lib/client/analytics";
import {Input} from "@/lib/client/components/ui/input";
import {Controller, FormProvider, useForm} from "react-hook-form";
import {formatBytes, formatNumber} from "@/lib/utils/formatting/number";
import {MAX_IMPORT_FILE_SIZE, MAX_IMPORT_ROWS} from "@/lib/utils/constants";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";
import {Field, FieldError, FieldGroup, FieldLabel} from "@/lib/client/components/ui/field";
import {useCreateImportJobMutation} from "@/lib/client/react-query/query-mutations/imports.mutations";
import {type ImportSearch, ImportUploadFormValues, importUploadSchema} from "@/lib/schemas/imports.schema";


export function ImportUploadForm() {
    const fieldId = useId();
    const navigate = useNavigate();
    const createMutation = useCreateImportJobMutation();
    const [fileInputResetKey, setFileInputResetKey] = useState(0);
    const form = useForm<ImportUploadFormValues>({ resolver: zodResolver(importUploadSchema) });

    const { isSubmitting } = form.formState;
    const selectedFile = form.watch("file");

    useEffect(() => {
        captureEvent("import_opened", {});
    }, []);

    const handleSubmit = async (values: ImportUploadFormValues) => {
        try {
            const formData = new FormData();
            formData.set("file", values.file);

            const result = await createMutation.mutateAsync({ data: formData });
            captureEvent("import_submitted", { source: result.source });

            await navigate({
                to: ".",
                resetScroll: false,
                search: (prev: ImportSearch) => ({ ...prev, page: 1, jobId: result.jobId }),
            });

            form.reset();
            setFileInputResetKey(key => key + 1);
        }
        catch {
            // Mutation errors are shown by global handler. Keep file for retry
        }
    };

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

                <FieldGroup>
                    <Controller
                        name="file"
                        control={form.control}
                        render={({ field: { onChange, value: _value, ...field }, fieldState }) => (
                            <Field data-invalid={fieldState.invalid} data-disabled={isSubmitting}>
                                <FieldLabel
                                    htmlFor={`${fieldId}-file`}
                                    className="group flex min-h-44 w-full cursor-pointer flex-col items-center justify-center rounded-xl border
                                    border-dashed border-muted-foreground/60 bg-background/40 p-6 text-center transition hover:border-brand hover:bg-brand/5"
                                >
                                    <UploadCloud
                                        className="mb-2 size-8 text-muted-foreground transition group-hover:text-brand"
                                    />

                                    <span className="text-sm font-medium">
                                        {selectedFile ? selectedFile.name : "Click to choose a JSON file"}
                                    </span>

                                    {selectedFile &&
                                        <span className="mt-1 text-xs text-muted-foreground">
                                            {formatBytes(selectedFile.size)}
                                        </span>
                                    }

                                    <Input
                                        key={fileInputResetKey}
                                        {...field}
                                        type="file"
                                        className="sr-only"
                                        id={`${fieldId}-file`}
                                        disabled={isSubmitting}
                                        accept=".json,application/json,text/plain"
                                        aria-invalid={fieldState.invalid}
                                        onChange={(ev) => onChange(ev.target.files?.[0])}
                                    />
                                </FieldLabel>
                                <FieldError errors={[fieldState.error]}/>
                            </Field>
                        )}
                    />
                </FieldGroup>
                <FormSubmitButton icon={<UploadCloud data-icon="inline-start"/>} disabled={!selectedFile} isLoading={isSubmitting}>
                    Import File
                </FormSubmitButton>
            </form>
        </FormProvider>
    );
}
