import {Button} from "@/lib/client/components/ui/button";
import {useConfirmBlocker} from "@/lib/client/hooks/use-confirm-blocker";
import {FormSubmitButton} from "@/lib/client/components/forms/FormSubmitButton";


interface SettingsUnsavedBarProps {
    isDirty: boolean;
    isPending: boolean;
    onDiscard: () => void;
    submitLabel?: string;
}


export function SettingsUnsavedBar({ isDirty, isPending, onDiscard, submitLabel = "Save changes" }: SettingsUnsavedBarProps) {
    useConfirmBlocker({
        cancelLabel: "Stay",
        confirmLabel: "Leave",
        variant: "destructive",
        when: isDirty && !isPending,
        title: "Leave without saving?",
        description: "Your settings changes will be lost if you leave this page.",
    });

    if (!isDirty && !isPending) {
        return null;
    }

    return (
        <div
            role="region"
            aria-label="Unsaved changes"
            className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/35
            bg-card/95 px-4 py-3 shadow-lg backdrop-blur-md"
        >
            <div className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                <span className="size-2 shrink-0 rounded-full bg-brand"/>
                <span>
                    You have unsaved changes
                </span>
            </div>
            <div className="flex items-center gap-2">
                <Button size="sm" type="button" variant="ghost" disabled={isPending} onClick={onDiscard}>
                    Discard
                </Button>
                <FormSubmitButton size="sm" isLoading={isPending}>
                    {submitLabel}
                </FormSubmitButton>
            </div>
        </div>
    );
}
