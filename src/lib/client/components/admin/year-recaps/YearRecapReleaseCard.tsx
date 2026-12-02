import {useId} from "react";
import {Badge} from "@/lib/client/components/ui/badge";
import {formatDate} from "@/lib/utils/formatting/date";
import {useMutationFeedback} from "@/lib/client/hooks/use-mutation-feedback";
import {RadioGroup} from "@/lib/client/components/ui/radio-group";
import {RadioOptionCard} from "@/lib/client/components/forms/RadioOptionCard";
import {SaveFeedbackIndicator} from "@/lib/client/components/general/SaveFeedbackIndicator";
import type {YearRecapReleaseMode, YearRecapReleaseStatus} from "@/lib/types/year-recap.types";
import {useAdminUpdateYearRecapReleaseMutation} from "@/lib/client/react-query/query-mutations/admin.mutations";
import {Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle} from "@/lib/client/components/ui/card";
import {FieldError, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";


const releaseModes: { value: YearRecapReleaseMode; label: string; description: string }[] = [
    {
        value: "automatic",
        label: "Automatic",
        description: "Follow the December 20 release schedule.",
    },
    {
        value: "enabled",
        label: "Enabled",
        description: "Make this recap available now.",
    },
    {
        value: "disabled",
        label: "Disabled",
        description: "Keep this recap unavailable, even after its release date.",
    },
];


export function YearRecapReleaseCard({ release }: { release: YearRecapReleaseStatus }) {
    const fieldId = useId();
    const mutation = useAdminUpdateYearRecapReleaseMutation();
    const feedback = useMutationFeedback(mutation, true);
    const selectedMode = mutation.isPending ? mutation.variables.data.mode : release.mode;

    return (
        <Card role="region" aria-label={`${release.year} recap release`}>
            <CardHeader>
                <CardTitle>
                    {release.year} recap
                </CardTitle>
                <CardDescription>
                    Automatic release: {formatDate(release.automaticReleaseAt)} at 00:00 UTC.
                </CardDescription>
                <CardAction>
                    <Badge variant={release.isAvailable ? "success" : "secondary"}>
                        {release.isAvailable ? "Available" : "Unavailable"}
                    </Badge>
                </CardAction>
            </CardHeader>
            <CardContent>
                <FieldSet
                    disabled={feedback.pending}
                    aria-busy={feedback.pending}
                    data-save-feedback={feedback.pending && !feedback.loading ? "waiting" : undefined}
                >
                    <FieldLegend id={`${fieldId}-mode`} variant="label">
                        Release mode
                    </FieldLegend>
                    <RadioGroup
                        value={selectedMode}
                        disabled={feedback.pending}
                        aria-labelledby={`${fieldId}-mode`}
                        className="grid gap-3 sm:grid-cols-3"
                        aria-describedby={`${fieldId}-save-status`}
                        onValueChange={mode => mutation.mutate({ data: { year: release.year, mode: mode as YearRecapReleaseMode } })}
                    >
                        {releaseModes.map((mode) => (
                            <RadioOptionCard
                                key={mode.value}
                                value={mode.value}
                                label={mode.label}
                                disabled={feedback.loading}
                                id={`${fieldId}-${mode.value}`}
                                description={mode.description}
                            />
                        ))}
                    </RadioGroup>
                    <p
                        id={`${fieldId}-save-status`}
                        className="flex items-center gap-2 text-xs text-muted-foreground"
                    >
                        <SaveFeedbackIndicator {...feedback}/>
                        {feedback.loading
                            ? "Saving release mode…"
                            : "Changes save automatically and apply to all accounts."
                        }
                    </p>
                    {mutation.isError &&
                        <FieldError>
                            {mutation.error.message}
                        </FieldError>
                    }
                </FieldSet>
            </CardContent>
        </Card>
    );
}
