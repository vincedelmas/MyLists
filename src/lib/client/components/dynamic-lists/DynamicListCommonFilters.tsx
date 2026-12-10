import {MediaType, Status} from "@/lib/utils/enums";
import {Input} from "@/lib/client/components/ui/input";
import {Button} from "@/lib/client/components/ui/button";
import {Checkbox} from "@/lib/client/components/ui/checkbox";
import {Separator} from "@/lib/client/components/ui/separator";
import type {DynamicListSpec} from "@/lib/schemas/dynamic-lists.schema";
import {Alert, AlertDescription} from "@/lib/client/components/ui/alert";
import {FilterSelect} from "@/lib/client/components/general/FilterSelect";
import {getAvailableMediaStatuses} from "@/lib/client/components/media/browse/media-browse.config";
import {DynamicListEditorSection} from "@/lib/client/components/dynamic-lists/DynamicListEditorFields";
import {MediaFilterCheckboxGroup} from "@/lib/client/components/media/browse/MediaFilterCheckboxGroup";
import {ActivityMonthInputs, useActivityFilterState} from "@/lib/client/components/media/browse/FilterPrimitives";
import {Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet} from "@/lib/client/components/ui/field";
import {
    DYNAMIC_LIST_MAX_RELATIVE_MONTHS,
    DYNAMIC_LIST_MIN_RELATIVE_MONTHS,
    MAX_MEDIA_FILTER_VALUES,
    MEDIA_RATING_MAX,
    MEDIA_RATING_MIN,
} from "@/lib/utils/constants";


interface DynamicListCommonFiltersProps {
    fieldId: string;
    disabled: boolean;
    optionsError: boolean;
    genreOptions: string[];
    optionsLoading: boolean;
    activityYears?: number[];
    onRetryOptions: () => void;
    errors: Record<string, string>;
    mediaTypes: readonly MediaType[];
    filters: DynamicListSpec["filters"];
    onChange: (filters: Partial<DynamicListSpec["filters"]>) => void;
}


export const DynamicListCommonFilters = (props: DynamicListCommonFiltersProps) => {
    const {
        fieldId, filters, mediaTypes, errors, disabled, genreOptions,
        activityYears, optionsLoading, optionsError, onRetryOptions, onChange,
    } = props;

    const statuses = [...new Set([
        ...getAvailableMediaStatuses(mediaTypes),
        ...(filters.statuses ?? []),
    ])];

    const activityState = useActivityFilterState({
        commitInvalid: true,
        value: filters.activity,
        availableYears: activityYears,
        onChange: activity => onChange({ activity }),
    });

    const activityPeriodValue = activityState.customActive
        ? "custom"
        : filters.activity?.year !== undefined
            ? String(filters.activity.year)
            : "any";

    const handleActivityPeriodChange = (value: string) => {
        if (value === "any") {
            activityState.reset();
            return;
        }
        if (value === "custom") {
            activityState.openCustomRange();
            return;
        }
        activityState.selectYear(Number(value));
    };

    const handleStatusChange = (status: Status, checked: boolean) => {
        const statuses = checked
            ? [...(filters.statuses ?? []), status]
            : filters.statuses?.filter(value => value !== status);

        onChange({ statuses: statuses?.length ? statuses : undefined });
    };

    return (
        <FieldGroup>
            <DynamicListEditorSection number="02" title="Progress & rating" description="Bring together your plans, ongoing titles or finished favorites.">
                <FieldGroup className="grid sm:grid-cols-2">
                    {(["favorite", "rated", "hasComment"] as const).map(key =>
                        <Field key={key}>
                            <FieldLabel htmlFor={`${fieldId}-${key}`}>
                                {key === "favorite" ? "Favorites" : key === "rated" ? "Rating state" : "Comments"}
                            </FieldLabel>
                            <FilterSelect
                                className="w-full"
                                id={`${fieldId}-${key}`}
                                value={filters[key] === undefined ? "any" : String(filters[key])}
                                onChange={value => onChange({ [key]: value === "any" ? undefined : value === "true" })}
                                options={[
                                    { value: "any", label: "All titles" },
                                    {
                                        value: "true", label: key === "favorite"
                                            ? "Favorites only" : key === "rated"
                                                ? "Rated only" : "With a comment"
                                    },
                                    {
                                        value: "false",
                                        label: key === "favorite" ? "Exclude favorites" : key === "rated"
                                            ? "Unrated only"
                                            : "Without a comment"
                                    },
                                ]}
                            />
                        </Field>
                    )}
                    {(["minRating", "maxRating"] as const).map((key, idx) =>
                        <Field key={key} data-invalid={!!errors[`filters.${key}`]}>
                            <FieldLabel htmlFor={`${fieldId}-${key}`}>
                                {idx === 0 ? `Minimum rating / ${MEDIA_RATING_MAX}` : `Maximum rating / ${MEDIA_RATING_MAX}`}
                            </FieldLabel>

                            <Input
                                id={`${fieldId}-${key}`}
                                value={filters[key] ?? ""}
                                type="number" min={MEDIA_RATING_MIN} max={MEDIA_RATING_MAX} step={0.5}
                                aria-invalid={!!errors[`filters.${key}`]}
                                placeholder={idx === 0 ? "No minimum" : "No maximum"}
                                onChange={ev => onChange({ [key]: ev.target.value === "" ? undefined : Number(ev.target.value) })}
                            />

                            <FieldError>{errors[`filters.${key}`]}</FieldError>
                        </Field>
                    )}
                </FieldGroup>
                <FieldSet>
                    <FieldLegend variant="label">
                        Statuses
                    </FieldLegend>
                    <FieldDescription>
                        {filters.statuses?.length === 0
                            ? "No statuses match these saved rules. Select a status to include titles."
                            : "Match any selected status. Leave all unchecked to include any status."}
                    </FieldDescription>
                    <FieldGroup className="grid grid-cols-2 gap-3">
                        {statuses.map((status, index) =>
                            <Field key={status} orientation="horizontal">
                                <Checkbox
                                    id={`${fieldId}-status-${index}`}
                                    checked={filters.statuses?.includes(status) ?? false}
                                    onCheckedChange={checked => handleStatusChange(status, checked)}
                                />
                                <FieldLabel htmlFor={`${fieldId}-status-${index}`}>
                                    {status}
                                </FieldLabel>
                            </Field>
                        )}
                    </FieldGroup>
                    <FieldError>{errors["filters.statuses"]}</FieldError>
                </FieldSet>
            </DynamicListEditorSection>

            {filters.genres?.length ?
                <FieldSet className="rounded-xl border p-4">
                    <FieldLegend variant="label">
                        Rules across all types
                    </FieldLegend>
                    <FieldDescription>
                        These existing genre rules apply to every media type.
                    </FieldDescription>

                    <MediaFilterCheckboxGroup
                        title="Genres"
                        items={genreOptions}
                        selected={filters.genres}
                        error={errors["filters.genres"]}
                        maxSelected={MAX_MEDIA_FILTER_VALUES}
                        disabled={disabled || optionsLoading}
                        onChange={values => onChange({ genres: values.length ? values : undefined })}
                    />

                    {optionsError &&
                        <Alert variant="destructive">
                            <AlertDescription>
                                We couldn’t load filter options. Your selections are still here.{" "}
                                <Button type="button" variant="ghost" size="sm" onClick={onRetryOptions}>
                                    Try again
                                </Button>
                            </AlertDescription>
                        </Alert>
                    }
                </FieldSet>
                :
                null
            }

            <DynamicListEditorSection number="03" title="Dates & time" description="Find older plans, recent additions or titles from a particular era.">
                <FieldGroup className="grid sm:grid-cols-2">
                    {([
                        { key: "addedBefore", label: "Added more than … months ago" },
                        { key: "addedWithin", label: "Added within … months" },
                        { key: "updatedBefore", label: "Not updated for … months" },
                    ] as const).map(({ key, label }) =>
                        <Field key={key} data-invalid={!!(errors[`filters.${key}.monthsAgo`] || errors[`filters.${key}`])}>
                            <FieldLabel htmlFor={`${fieldId}-${key}`}>
                                {label}
                            </FieldLabel>
                            <Input
                                placeholder="Any time"
                                id={`${fieldId}-${key}`}
                                value={filters[key]?.monthsAgo ?? ""}
                                type="number" min={DYNAMIC_LIST_MIN_RELATIVE_MONTHS} max={DYNAMIC_LIST_MAX_RELATIVE_MONTHS} step={1}
                                aria-invalid={!!(errors[`filters.${key}.monthsAgo`] || errors[`filters.${key}`])}
                                onChange={ev => onChange({ [key]: ev.target.value === "" ? undefined : { monthsAgo: Number(ev.target.value) } })}
                            />
                            <FieldError>
                                {errors[`filters.${key}.monthsAgo`] || errors[`filters.${key}`]}
                            </FieldError>
                        </Field>
                    )}
                </FieldGroup>
                <FieldDescription>
                    These periods move with the calendar, so a six-month rule stays six months old.
                </FieldDescription>
                <Separator/>
                <FieldGroup>
                    <Field data-invalid={!!(errors["filters.activity"] || errors["filters.activity.year"])}>
                        <FieldLabel htmlFor={`${fieldId}-activity-period`}>
                            Activity period
                        </FieldLabel>
                        <FilterSelect
                            className="w-full"
                            value={activityPeriodValue}
                            id={`${fieldId}-activity-period`}
                            onChange={handleActivityPeriodChange}
                            options={[
                                { value: "any", label: "Any time" },
                                ...activityState.years.map(year => ({ value: String(year), label: `Active in ${year}` })),
                                { value: "custom", label: "Custom month range" },
                            ]}
                        />
                        <FieldError>
                            {errors["filters.activity"] || errors["filters.activity.year"]}
                        </FieldError>
                    </Field>
                    {activityState.customActive &&
                        <ActivityMonthInputs
                            disabled={disabled}
                            id={`${fieldId}-activity`}
                            onChange={activityState.updateMonths}
                            endMonth={activityState.draft.endMonth}
                            startMonth={activityState.draft.startMonth}
                            endError={errors["filters.activity.endMonth"] ?? activityState.endMonthError}
                            startError={errors["filters.activity.startMonth"] ?? activityState.startMonthError}
                        />
                    }
                </FieldGroup>
                <Separator/>
                <FieldGroup className="grid sm:grid-cols-2">
                    {(["minReleaseYear", "maxReleaseYear"] as const).map((key, index) =>
                        <Field key={key} data-invalid={!!errors[`filters.${key}`]}>
                            <FieldLabel htmlFor={`${fieldId}-${key}`}>
                                {index === 0 ? "First release year" : "Last release year"}
                            </FieldLabel>
                            <Input
                                placeholder="Any year"
                                id={`${fieldId}-${key}`}
                                value={filters[key] ?? ""}
                                type="number" min={1} max={9999} step={1}
                                aria-invalid={!!errors[`filters.${key}`]}
                                onChange={ev => onChange({ [key]: ev.target.value === "" ? undefined : Number(ev.target.value) })}
                            />
                            <FieldError>{errors[`filters.${key}`]}</FieldError>
                        </Field>
                    )}
                </FieldGroup>
            </DynamicListEditorSection>
        </FieldGroup>
    );
};
